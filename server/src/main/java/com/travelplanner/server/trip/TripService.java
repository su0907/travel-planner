package com.travelplanner.server.trip;

import java.time.ZoneId;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TripService {

    private static final String SOURCE_USER = "USER";

    private final TripRepository tripRepository;
    private final PlaceDetailsClient placeDetailsClient;

    public TripService(TripRepository tripRepository, PlaceDetailsClient placeDetailsClient) {
        this.tripRepository = tripRepository;
        this.placeDetailsClient = placeDetailsClient;
    }

    // ===== 목록 =====

    @Transactional(readOnly = true)
    public List<TripSummary> list(Long userId) {
        return tripRepository.findSummaries(userId);
    }

    // ===== 상세 (장소 정보는 Google에서 조회해서 채운다) =====

    public TripDto.Detail get(Long id, Long userId) {
        Trip trip = tripRepository.findWithDaysByIdAndUserId(id, userId).orElseThrow(() -> notFound(id));

        // 장소·숙소·공항 모두 placeId 로만 저장했으므로 조회할 때 이름·좌표를 가져온다.
        Set<String> placeIds = trip.getDays().stream()
                .flatMap(day -> day.getStops().stream())
                .map(TripStop::getPlaceId)
                .collect(Collectors.toCollection(HashSet::new));
        trip.getDays().stream()
                .map(TripDay::getLodgingPlaceId)
                .filter(lodgingId -> lodgingId != null && !lodgingId.isBlank())
                .forEach(placeIds::add);
        if (trip.getAirportPlaceId() != null && !trip.getAirportPlaceId().isBlank()) {
            placeIds.add(trip.getAirportPlaceId());
        }
        if (trip.getDepartureAirportPlaceId() != null && !trip.getDepartureAirportPlaceId().isBlank()) {
            placeIds.add(trip.getDepartureAirportPlaceId());
        }

        Map<String, TripDto.PlaceView> places = placeIds.parallelStream()
                .collect(Collectors.toConcurrentMap(
                        Function.identity(),
                        placeId -> placeDetailsClient.find(placeId)
                                .orElse(new TripDto.PlaceView(placeId, null, null, null, null))));

        List<TripDto.DayView> days = trip.getDays().stream()
                .map(day -> new TripDto.DayView(
                        day.getDayNumber(),
                        placeViewOrNull(places, day.getLodgingPlaceId()),
                        day.getStops().stream()
                                .map(stop -> new TripDto.StopView(
                                        stop.getOrderIndex(),
                                        places.get(stop.getPlaceId()),
                                        stop.getDwellMinutes(),
                                        stop.getArrivalTime(),
                                        stop.getDepartureTime(),
                                        stop.isFixed(),
                                        stop.getSource() == null ? SOURCE_USER : stop.getSource()))
                                .toList()))
                .toList();

        return new TripDto.Detail(
                trip.getId(), trip.getTitle(), trip.getUpdatedAt(),
                trip.getDestination(), trip.getStartDate(), trip.getTravelMode(),
                trip.getLodgingPlaceId(), trip.getTimeZone(),
                trip.getArrivalTime(), trip.getDepartureTime(),
                placeViewOrNull(places, trip.getAirportPlaceId()),
                placeViewOrNull(places, trip.getDepartureAirportPlaceId()),
                days);
    }

    private TripDto.PlaceView placeViewOrNull(Map<String, TripDto.PlaceView> places, String placeId) {
        if (placeId == null || placeId.isBlank()) {
            return null;
        }
        return places.get(placeId);
    }

    // ===== 생성 / 수정 / 삭제 =====

    @Transactional
    public TripSummary create(Long userId, TripDto.SaveRequest request) {
        validate(request);
        Trip trip = new Trip(request.title().trim(), userId);
        applyTripInfo(trip, request);
        applyDays(trip, request);
        return toSummary(tripRepository.save(trip));
    }

    @Transactional
    public TripSummary update(Long id, Long userId, TripDto.SaveRequest request) {
        validate(request);
        Trip trip = tripRepository.findByIdAndUserId(id, userId).orElseThrow(() -> notFound(id));
        trip.update(request.title().trim());
        applyTripInfo(trip, request);
        trip.clearDays();
        tripRepository.flush(); // 기존 일차/장소를 먼저 삭제한 뒤 새로 넣는다.
        applyDays(trip, request);
        return toSummary(tripRepository.save(trip));
    }

    @Transactional
    public void delete(Long id, Long userId) {
        Trip trip = tripRepository.findByIdAndUserId(id, userId).orElseThrow(() -> notFound(id));
        tripRepository.delete(trip);
    }

    // ===== 내부 =====

    private void validate(TripDto.SaveRequest request) {
        String timeZone = blankToNull(request.timeZone());
        if (timeZone != null && !ZoneId.getAvailableZoneIds().contains(timeZone)) {
            throw badRequest("시간대 형식이 올바르지 않습니다. 예: Asia/Tokyo (" + timeZone + ")");
        }

        Set<Integer> seen = new HashSet<>();
        for (TripDto.DayRequest day : request.days()) {
            if (!seen.add(day.dayNumber())) {
                throw badRequest("일차 번호가 중복되었습니다: " + day.dayNumber());
            }
            if (day.placeIds() == null && day.stops() == null) {
                throw badRequest(day.dayNumber() + "일차: placeIds 또는 stops 중 하나가 필요합니다.");
            }
            if (day.placeIds() != null && day.stops() != null) {
                throw badRequest(day.dayNumber() + "일차: placeIds 와 stops 는 함께 보낼 수 없습니다.");
            }
            if (day.stops() != null) {
                for (TripDto.StopRequest stop : day.stops()) {
                    if (stop.arrivalTime() != null && stop.departureTime() != null
                            && stop.departureTime().isBefore(stop.arrivalTime())) {
                        throw badRequest(day.dayNumber() + "일차: 출발 시각이 도착 시각보다 빠릅니다.");
                    }
                }
            }
        }
    }

    private void applyTripInfo(Trip trip, TripDto.SaveRequest request) {
        trip.updateTripInfo(
                blankToNull(request.destination()),
                request.startDate(),
                blankToNull(request.travelMode()),
                blankToNull(request.lodgingPlaceId()),
                blankToNull(request.timeZone()),
                request.arrivalTime(),
                request.departureTime());
        trip.updateAirport(
                blankToNull(request.airportPlaceId()),
                blankToNull(request.departureAirportPlaceId()));
    }

    private void applyDays(Trip trip, TripDto.SaveRequest request) {
        request.days().stream()
                .sorted(Comparator.comparingInt(TripDto.DayRequest::dayNumber))
                .forEach(dayRequest -> {
                    TripDay day = new TripDay(trip, dayRequest.dayNumber());
                    day.updateLodging(blankToNull(dayRequest.lodgingPlaceId()));

                    List<TripDto.StopRequest> stops = resolveStops(dayRequest);
                    stops.forEach(stop -> day.addStop(stop.placeId()));
                    for (int i = 0; i < stops.size(); i++) {
                        TripDto.StopRequest stop = stops.get(i);
                        day.getStops().get(i).applyPlan(
                                stop.dwellMinutes(),
                                stop.arrivalTime(),
                                stop.departureTime(),
                                Boolean.TRUE.equals(stop.fixed()),
                                stop.source() == null ? SOURCE_USER : stop.source());
                    }

                    trip.addDay(day);
                });
    }

    /** stops 가 있으면 그대로, placeIds 만 있으면 장소별 정보가 빈 stops 로 바꾼다. */
    private List<TripDto.StopRequest> resolveStops(TripDto.DayRequest dayRequest) {
        if (dayRequest.stops() != null) {
            return dayRequest.stops();
        }
        return dayRequest.placeIds().stream()
                .map(placeId -> new TripDto.StopRequest(placeId, null, null, null, null, null))
                .toList();
    }

    private TripSummary toSummary(Trip trip) {
        long stopCount = trip.getDays().stream().mapToLong(d -> d.getStops().size()).sum();
        // 일차 번호 0은 일차에 배정하지 않은 장소 보관함이라 일차 수에는 세지 않는다.
        long dayCount = trip.getDays().stream().filter(d -> d.getDayNumber() > 0).count();
        return new TripSummary(
                trip.getId(), trip.getTitle(), trip.getUpdatedAt(),
                dayCount, stopCount);
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private TripException badRequest(String message) {
        return new TripException(HttpStatus.BAD_REQUEST, message);
    }

    private TripException notFound(Long id) {
        return new TripException(HttpStatus.NOT_FOUND, "여행을 찾을 수 없습니다. (id=" + id + ")");
    }
}
