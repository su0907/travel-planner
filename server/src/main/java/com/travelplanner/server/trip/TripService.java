package com.travelplanner.server.trip;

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

    private final TripRepository tripRepository;
    private final PlaceDetailsClient placeDetailsClient;

    public TripService(TripRepository tripRepository, PlaceDetailsClient placeDetailsClient) {
        this.tripRepository = tripRepository;
        this.placeDetailsClient = placeDetailsClient;
    }

    // ===== 목록 =====

    @Transactional(readOnly = true)
    public List<TripSummary> list() {
        return tripRepository.findSummaries();
    }

    // ===== 상세 (장소 정보는 Google에서 조회해서 채운다) =====

    public TripDto.Detail get(Long id) {
        Trip trip = tripRepository.findWithDaysById(id).orElseThrow(() -> notFound(id));

        Set<String> placeIds = trip.getDays().stream()
                .flatMap(day -> day.getStops().stream())
                .map(TripStop::getPlaceId)
                .collect(Collectors.toSet());

        Map<String, TripDto.PlaceView> places = placeIds.parallelStream()
                .collect(Collectors.toConcurrentMap(
                        Function.identity(),
                        placeId -> placeDetailsClient.find(placeId)
                                .orElse(new TripDto.PlaceView(placeId, null, null, null, null))));

        List<TripDto.DayView> days = trip.getDays().stream()
                .map(day -> new TripDto.DayView(
                        day.getDayNumber(),
                        day.getStops().stream()
                                .map(stop -> new TripDto.StopView(
                                        stop.getOrderIndex(), places.get(stop.getPlaceId())))
                                .toList()))
                .toList();

        return new TripDto.Detail(trip.getId(), trip.getTitle(), trip.getUpdatedAt(), days);
    }

    // ===== 생성 / 수정 / 삭제 =====

    @Transactional
    public TripSummary create(TripDto.SaveRequest request) {
        validate(request);
        Trip trip = new Trip(request.title().trim());
        applyDays(trip, request);
        return toSummary(tripRepository.save(trip));
    }

    @Transactional
    public TripSummary update(Long id, TripDto.SaveRequest request) {
        validate(request);
        Trip trip = tripRepository.findById(id).orElseThrow(() -> notFound(id));
        trip.update(request.title().trim());
        trip.clearDays();
        tripRepository.flush(); // 기존 일차/장소를 먼저 삭제한 뒤 새로 넣는다.
        applyDays(trip, request);
        return toSummary(tripRepository.save(trip));
    }

    @Transactional
    public void delete(Long id) {
        if (!tripRepository.existsById(id)) {
            throw notFound(id);
        }
        tripRepository.deleteById(id);
    }

    // ===== 내부 =====

    private void validate(TripDto.SaveRequest request) {
        Set<Integer> seen = new HashSet<>();
        for (TripDto.DayRequest day : request.days()) {
            if (!seen.add(day.dayNumber())) {
                throw new TripException(HttpStatus.BAD_REQUEST,
                        "일차 번호가 중복되었습니다: " + day.dayNumber());
            }
        }
    }

    private void applyDays(Trip trip, TripDto.SaveRequest request) {
        request.days().stream()
                .sorted(Comparator.comparingInt(TripDto.DayRequest::dayNumber))
                .forEach(dayRequest -> {
                    TripDay day = new TripDay(trip, dayRequest.dayNumber());
                    dayRequest.placeIds().forEach(day::addStop);
                    trip.addDay(day);
                });
    }

    private TripSummary toSummary(Trip trip) {
        long stopCount = trip.getDays().stream().mapToLong(d -> d.getStops().size()).sum();
        return new TripSummary(
                trip.getId(), trip.getTitle(), trip.getUpdatedAt(),
                (long) trip.getDays().size(), stopCount);
    }

    private TripException notFound(Long id) {
        return new TripException(HttpStatus.NOT_FOUND, "여행을 찾을 수 없습니다. (id=" + id + ")");
    }
}