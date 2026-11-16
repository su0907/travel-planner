package com.travelplanner.server.schedule;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import com.travelplanner.server.route.GoogleRoutesClient;
import com.travelplanner.server.route.RouteDto;

/**
 * 일정이 장소들의 영업시간·비행 시각과 맞는지 확인한다.
 *
 * <ol>
 *   <li>하루 시작 시각부터 이동·체류 시간을 더해 장소별 도착·출발 시각을 구한다.
 *       1일차는 공항 도착 시각 + 여유 시간 이후에만 시작할 수 있다.
 *       출발지(공항·숙소)가 주어지면 거기서 첫 장소까지 이동 시간도 더한다.</li>
 *   <li>장소별 영업시간을 조회해 도착 시각에 영업 중인지, 머무는 중에 닫지는 않는지 판정한다.</li>
 *   <li>마지막 날은 공항 출발 시각 - 여유 시간 안에 일정이 끝나는지 확인한다.
 *       공항 placeId 가 주어지면 마지막 장소에서 공항까지 이동 시간도 뺀다.</li>
 * </ol>
 *
 * 구글 영업시간 중 "정기 영업시간"만 반영한다. 공휴일·임시 휴무 같은 특별 영업시간은 반영하지 않는다.
 */
@Service
public class ScheduleService {

    private static final LocalTime DEFAULT_DAY_START = LocalTime.of(9, 0);
    private static final int DEFAULT_DWELL_MINUTES = 60;
    /** 공항 도착 후 입국 수속·이동에 쓰는 여유 시간(분)의 기본값. 1일차 시작 시각에 더한다. */
    static final int DEFAULT_ARRIVAL_BUFFER_MINUTES = 120;
    /** 공항 출발 전에 미리 도착해 있어야 하는 여유 시간(분)의 기본값. 마지막 날 마감 시각에서 뺀다. */
    static final int DEFAULT_DEPARTURE_BUFFER_MINUTES = 180;
    /** 한 번에 확인할 수 있는 서로 다른 장소 수. 구글 호출 요금을 막기 위한 상한이다. */
    private static final int MAX_PLACES = 100;

    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT);

    private final OpeningHoursClient openingHoursClient;
    private final GoogleRoutesClient routesClient;

    public ScheduleService(OpeningHoursClient openingHoursClient, GoogleRoutesClient routesClient) {
        this.openingHoursClient = openingHoursClient;
        this.routesClient = routesClient;
    }

    public ScheduleDto.ValidateResponse validate(ScheduleDto.ValidateRequest request) {
        LocalDate startDate = parseDate(request.startDate());
        LocalTime dayStart = parseTime(request.dayStartTime());
        LocalTime arrival = parseOptionalTime(request.arrivalTime(), "공항 도착 시각");
        LocalTime departure = parseOptionalTime(request.departureTime(), "공항 출발 시각");
        int defaultDwell = request.defaultDwellMinutes() == null
                ? DEFAULT_DWELL_MINUTES
                : request.defaultDwellMinutes();
        int arrivalBuffer = request.arrivalBufferMinutes() == null
                ? DEFAULT_ARRIVAL_BUFFER_MINUTES
                : request.arrivalBufferMinutes();
        int departureBuffer = request.departureBufferMinutes() == null
                ? DEFAULT_DEPARTURE_BUFFER_MINUTES
                : request.departureBufferMinutes();

        List<ScheduleDto.Day> days = request.days().stream()
                .sorted(Comparator.comparingInt(ScheduleDto.Day::dayNumber))
                .toList();
        checkDays(days);

        Set<String> placeIds = new LinkedHashSet<>();
        days.forEach(day -> day.stops().forEach(stop -> placeIds.add(stop.placeId())));
        if (placeIds.size() > MAX_PLACES) {
            throw new ScheduleException(HttpStatus.BAD_REQUEST,
                    "한 번에 확인할 수 있는 장소는 최대 " + MAX_PLACES + "곳입니다. (" + placeIds.size() + "곳)");
        }
        Map<String, Optional<OpeningHoursClient.PlaceHours>> hours = fetchAll(placeIds);

        int lastDayNumber = days.get(days.size() - 1).dayNumber();
        List<ScheduleDto.DayResult> results = new ArrayList<>();
        for (ScheduleDto.Day day : days) {
            LocalDate date = startDate.plusDays(day.dayNumber() - 1L);
            // 도착 시각은 1일차에만, 출발 시각은 마지막 날에만 적용한다.
            LocalTime dayArrival = day.dayNumber() == 1 ? arrival : null;
            LocalTime dayDeparture = day.dayNumber() == lastDayNumber ? departure : null;
            results.add(evaluateDay(day, date, dayStart, defaultDwell, dayArrival, arrivalBuffer,
                    dayDeparture, departureBuffer, hours));
        }

        return new ScheduleDto.ValidateResponse(startDate.toString(), summarize(results), results);
    }

    // ===== 입력 확인 =====

    private LocalDate parseDate(String text) {
        try {
            return LocalDate.parse(text.trim());
        } catch (DateTimeParseException e) {
            throw new ScheduleException(HttpStatus.BAD_REQUEST,
                    "시작 날짜는 yyyy-MM-dd 형식이어야 합니다. 예: 2026-12-01 (" + text + ")");
        }
    }

    private LocalTime parseTime(String text) {
        if (text == null || text.isBlank()) {
            return DEFAULT_DAY_START;
        }
        try {
            return LocalTime.parse(text.trim());
        } catch (DateTimeParseException e) {
            throw new ScheduleException(HttpStatus.BAD_REQUEST,
                    "하루 시작 시각은 HH:mm 형식이어야 합니다. 예: 09:00 (" + text + ")");
        }
    }

    /** 없어도 되는 시각. 비어 있으면 null, 형식이 틀리면 400. */
    private LocalTime parseOptionalTime(String text, String label) {
        if (text == null || text.isBlank()) {
            return null;
        }
        try {
            return LocalTime.parse(text.trim());
        } catch (DateTimeParseException e) {
            throw new ScheduleException(HttpStatus.BAD_REQUEST,
                    label + "는 HH:mm 형식이어야 합니다. 예: 14:30 (" + text + ")");
        }
    }

    private void checkDays(List<ScheduleDto.Day> days) {
        Set<Integer> seen = new HashSet<>();
        for (ScheduleDto.Day day : days) {
            if (!seen.add(day.dayNumber())) {
                throw new ScheduleException(HttpStatus.BAD_REQUEST,
                        "일차 번호가 중복되었습니다: " + day.dayNumber());
            }
            List<Long> legs = day.legDurationsSeconds();
            int expected = Math.max(0, day.stops().size() - 1);
            if (legs != null && legs.size() != expected) {
                throw new ScheduleException(HttpStatus.BAD_REQUEST,
                        day.dayNumber() + "일차: 이동 시간(legDurationsSeconds)은 장소 수 - 1 = "
                                + expected + "개여야 합니다. (" + legs.size() + "개)");
            }
        }
    }

    // ===== 영업시간 조회 =====

    /** 장소별 영업시간을 동시에 조회한다. 조회에 실패한 장소는 빈 값이다. */
    private Map<String, Optional<OpeningHoursClient.PlaceHours>> fetchAll(Set<String> placeIds) {
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            Map<String, CompletableFuture<Optional<OpeningHoursClient.PlaceHours>>> futures = new LinkedHashMap<>();
            for (String placeId : placeIds) {
                futures.put(placeId,
                        CompletableFuture.supplyAsync(() -> openingHoursClient.find(placeId), executor));
            }
            Map<String, Optional<OpeningHoursClient.PlaceHours>> hours = new LinkedHashMap<>();
            futures.forEach((placeId, future) -> hours.put(placeId, future.join()));
            return hours;
        }
    }

    // ===== 하루 평가 =====

    /**
     * @param arrival         1일차의 공항 도착 시각. 1일차가 아니거나 입력이 없으면 null
     * @param arrivalBuffer   도착 후 여유 시간(분)
     * @param departure       마지막 날의 공항 출발 시각. 마지막 날이 아니거나 입력이 없으면 null
     * @param departureBuffer 출발 전 여유 시간(분)
     */
    private ScheduleDto.DayResult evaluateDay(
            ScheduleDto.Day day,
            LocalDate date,
            LocalTime dayStart,
            int defaultDwell,
            LocalTime arrival,
            int arrivalBuffer,
            LocalTime departure,
            int departureBuffer,
            Map<String, Optional<OpeningHoursClient.PlaceHours>> hours) {

        List<ScheduleDto.Stop> stops = day.stops();
        String startPlaceId = blankToNull(day.startPlaceId());
        String endPlaceId = blankToNull(day.endPlaceId());

        // 첫 장소에 도착하는 시각.
        // - 출발지가 있으면: 출발지를 떠나는 시각 + 첫 장소까지 이동 시간.
        //   떠나는 시각은 1일차에 도착 시각이 있으면 "도착 + 여유 시간", 아니면 하루 시작 시각이다.
        // - 출발지가 없으면: 하루 시작 시각. 도착 시각이 있으면 "도착 + 여유 시간"이 더 늦을 때만 그쪽을 따른다.
        LocalDateTime windowStart = date.atTime(dayStart);
        Integer startTravelMinutes = null;
        if (startPlaceId != null && !stops.isEmpty()) {
            LocalDateTime leave = arrival != null
                    ? date.atTime(arrival).plusMinutes(arrivalBuffer)
                    : date.atTime(dayStart);
            long seconds = travelSeconds(day.dayNumber(), startPlaceId, stops.get(0).placeId());
            windowStart = roundUpToMinute(leave.plusSeconds(seconds));
            startTravelMinutes = minutesOf(seconds);
        } else if (arrival != null) {
            LocalDateTime afterArrival = date.atTime(arrival).plusMinutes(arrivalBuffer);
            if (afterArrival.isAfter(windowStart)) {
                windowStart = afterArrival;
            }
        }

        // 일정이 끝나야 하는 시각. 출발 시각이 없으면 제한이 없다.
        // 공항이 주어지면 마지막 장소에서 공항까지 이동 시간만큼 더 일찍 끝나야 한다.
        LocalDateTime windowEnd = departure == null
                ? null
                : date.atTime(departure).minusMinutes(departureBuffer);
        Integer endTravelMinutes = null;
        if (windowEnd != null && endPlaceId != null && !stops.isEmpty()) {
            long seconds = travelSeconds(day.dayNumber(), stops.get(stops.size() - 1).placeId(), endPlaceId);
            windowEnd = windowEnd.minusSeconds(seconds).truncatedTo(ChronoUnit.MINUTES);
            endTravelMinutes = minutesOf(seconds);
        }

        String startText = clockOf(windowStart, date);
        String endText = windowEnd == null ? null : clockOf(windowEnd, date);

        if (stops.isEmpty()) {
            return new ScheduleDto.DayResult(day.dayNumber(), date.toString(), startText, endText,
                    null, null, List.of());
        }

        List<Integer> dwell = stops.stream()
                .map(stop -> stop.dwellMinutes() == null ? defaultDwell : stop.dwellMinutes())
                .toList();
        List<ScheduleCalculator.Visit> visits =
                ScheduleCalculator.compute(windowStart, dwell, resolveLegs(day));

        List<ScheduleDto.StopResult> results = new ArrayList<>();
        for (int i = 0; i < stops.size(); i++) {
            String placeId = stops.get(i).placeId();
            ScheduleCalculator.Visit visit = visits.get(i);
            ScheduleDto.StopResult result = evaluateStop(placeId, visit, dwell.get(i), hours.get(placeId));
            if (windowEnd != null && visit.departure().isAfter(windowEnd)) {
                result = withWindowMessage(result,
                        "출발 일정 초과 (" + clockOf(visit.departure(), date) + " 종료)");
            }
            results.add(result);
        }
        return new ScheduleDto.DayResult(day.dayNumber(), date.toString(), startText, endText,
                startTravelMinutes, endTravelMinutes, results);
    }

    /** 두 장소 사이 자동차 이동 시간(초). 같은 장소면 0, 아니면 서버가 경로를 계산한다. */
    private long travelSeconds(int dayNumber, String fromPlaceId, String toPlaceId) {
        if (fromPlaceId.equals(toPlaceId)) {
            return 0;
        }
        RouteDto.Request request = new RouteDto.Request(
                new RouteDto.Waypoint(null, fromPlaceId, null, null),
                new RouteDto.Waypoint(null, toPlaceId, null, null),
                List.of(),
                false);
        RouteDto.Response route = routesClient.computeRoutes(request);
        if (route.legs() == null || route.legs().size() != 1) {
            throw new ScheduleException(HttpStatus.BAD_GATEWAY,
                    dayNumber + "일차: 출발지 또는 도착지까지의 이동 시간을 구하지 못했습니다.");
        }
        return route.legs().get(0).durationSeconds();
    }

    /** 분 단위로 올림. 화면에 보이는 시간보다 짧게 잡지 않기 위해서다. */
    private static int minutesOf(long seconds) {
        return (int) ((seconds + 59) / 60);
    }

    private static LocalDateTime roundUpToMinute(LocalDateTime time) {
        LocalDateTime truncated = time.truncatedTo(ChronoUnit.MINUTES);
        return truncated.equals(time) ? time : truncated.plusMinutes(1);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /** "HH:mm". 그날 날짜가 아니면 "다음날 01:00", "전날 23:00" 처럼 붙인다. */
    private static String clockOf(LocalDateTime time, LocalDate day) {
        String clock = time.format(CLOCK);
        if (time.toLocalDate().isAfter(day)) {
            return "다음날 " + clock;
        }
        if (time.toLocalDate().isBefore(day)) {
            return "전날 " + clock;
        }
        return clock;
    }

    private ScheduleDto.StopResult withWindowMessage(ScheduleDto.StopResult base, String windowMessage) {
        return new ScheduleDto.StopResult(
                base.placeId(), base.name(), base.date(), base.arrivalTime(), base.departureTime(),
                base.status(), base.hoursText(), base.weeklyHours(), base.minutesUntilClose(),
                base.message(), windowMessage);
    }

    /** 장소 사이 이동 시간(초). 요청에 있으면 그대로 쓰고, 없으면 서버가 경로를 계산한다. */
    private List<Long> resolveLegs(ScheduleDto.Day day) {
        List<ScheduleDto.Stop> stops = day.stops();
        if (stops.size() < 2) {
            return List.of();
        }
        if (day.legDurationsSeconds() != null) {
            return day.legDurationsSeconds();
        }

        List<RouteDto.Waypoint> points = stops.stream()
                .map(stop -> new RouteDto.Waypoint(null, stop.placeId(), null, null))
                .toList();
        RouteDto.Request routeRequest = new RouteDto.Request(
                points.get(0),
                points.get(points.size() - 1),
                points.subList(1, points.size() - 1),
                false);

        RouteDto.Response route = routesClient.computeRoutes(routeRequest);
        if (route.legs() == null || route.legs().size() != stops.size() - 1) {
            throw new ScheduleException(HttpStatus.BAD_GATEWAY,
                    day.dayNumber() + "일차: 경로 구간 수가 장소 수와 맞지 않습니다.");
        }
        return route.legs().stream().map(RouteDto.Leg::durationSeconds).toList();
    }

    // ===== 장소 하나 평가 =====

    private ScheduleDto.StopResult evaluateStop(
            String placeId,
            ScheduleCalculator.Visit visit,
            int dwellMinutes,
            Optional<OpeningHoursClient.PlaceHours> info) {

        LocalDateTime arrival = visit.arrival();
        String date = arrival.toLocalDate().toString();
        String arrivalText = arrival.format(CLOCK);
        String departureText = visit.departure().format(CLOCK);

        if (info == null || info.isEmpty()) {
            return stopResult(placeId, null, date, arrivalText, departureText,
                    ScheduleDto.STATUS_UNKNOWN, null, null, null, "영업시간 정보를 불러오지 못했어요.");
        }

        OpeningHoursClient.PlaceHours place = info.get();
        List<String> weekly = place.hours() == null ? null : place.hours().describeWeek();
        String status = place.businessStatus();
        if ("CLOSED_PERMANENTLY".equals(status)) {
            return stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_CLOSED, null, weekly, null, "폐업한 장소예요.");
        }
        if ("CLOSED_TEMPORARILY".equals(status)) {
            return stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_CLOSED, null, weekly, null, "임시 휴업 중인 장소예요.");
        }
        if (place.hours() == null) {
            return stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_UNKNOWN, null, null, null, "영업시간 정보가 없어요.");
        }

        String hoursText = place.hours().describe(arrival.getDayOfWeek());
        int arrivalMinute = OpeningHours.weekMinute(arrival.getDayOfWeek(), arrival.getHour(), arrival.getMinute());
        OpeningHours.Check check = place.hours().check(arrivalMinute, dwellMinutes);

        return switch (check.status()) {
            case OPEN -> stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_OPEN, hoursText, weekly, check.minutesUntilClose(), "영업 중이에요.");
            case CLOSES_DURING_VISIT -> stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_CLOSES_DURING_VISIT, hoursText, weekly, check.minutesUntilClose(),
                    "머무는 중에 문을 닫아요. 도착 후 " + check.minutesUntilClose() + "분 뒤 마감이에요.");
            case CLOSED -> stopResult(placeId, place.name(), date, arrivalText, departureText,
                    ScheduleDto.STATUS_CLOSED, hoursText, weekly, 0, "이 시간에는 영업하지 않아요.");
        };
    }

    private ScheduleDto.StopResult stopResult(
            String placeId, String name, String date, String arrivalTime, String departureTime,
            String status, String hoursText, List<String> weeklyHours, Integer minutesUntilClose, String message) {
        return new ScheduleDto.StopResult(
                placeId, name, date, arrivalTime, departureTime, status, hoursText, weeklyHours,
                minutesUntilClose, message, null);
    }

    private ScheduleDto.Summary summarize(List<ScheduleDto.DayResult> days) {
        int open = 0;
        int closesDuringVisit = 0;
        int closed = 0;
        int unknown = 0;
        int overWindow = 0;
        for (ScheduleDto.DayResult day : days) {
            for (ScheduleDto.StopResult stop : day.stops()) {
                switch (stop.status()) {
                    case ScheduleDto.STATUS_OPEN -> open++;
                    case ScheduleDto.STATUS_CLOSES_DURING_VISIT -> closesDuringVisit++;
                    case ScheduleDto.STATUS_CLOSED -> closed++;
                    default -> unknown++;
                }
                if (stop.windowMessage() != null) {
                    overWindow++;
                }
            }
        }
        return new ScheduleDto.Summary(open, closesDuringVisit, closed, unknown, overWindow);
    }
}