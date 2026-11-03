package com.travelplanner.server.route;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.travelplanner.server.route.RouteGeometry.LatLng;

/**
 * 구글 Routes API로 경로를 못 구했을 때 쓰는 마지막 수단.
 * 좌표만 알면 직선 거리로 방문 순서와 구간별 거리·시간을 추정해 돌려준다.
 */
@Component
public class EstimatedRouteBuilder {

    private static final Logger log = LoggerFactory.getLogger(EstimatedRouteBuilder.class);

    /** 직선 거리 대비 실제 도로 거리 보정 배수. */
    private static final double DETOUR_FACTOR = 1.3;
    /** 소요 시간 추정에 쓰는 평균 속도(km/h). 이동 수단을 알 수 없어 하나의 값을 쓴다. */
    private static final double ASSUMED_SPEED_KMH = 30.0;

    private final RestClient placesClient;
    private final String placesApiKey;

    public EstimatedRouteBuilder(
            @Value("${google.places.base-url}") String placesBaseUrl,
            @Value("${google.places.api-key}") String placesApiKey) {
        this.placesClient = RestClient.builder().baseUrl(placesBaseUrl).build();
        this.placesApiKey = placesApiKey;
    }

    /**
     * @return 모든 지점의 좌표를 알아내 계산에 성공하면 예상 경로, 하나라도 좌표를 못 구하면 빈 값
     */
    public Optional<RouteDto.Response> build(RouteDto.Request request) {
        List<RouteDto.Waypoint> intermediateWaypoints =
                request.intermediates() == null ? List.of() : request.intermediates();

        List<RouteDto.Waypoint> all = new ArrayList<>();
        all.add(request.origin());
        all.addAll(intermediateWaypoints);
        all.add(request.destination());

        List<Optional<LatLng>> resolved = resolveAll(all);
        if (resolved.stream().anyMatch(Optional::isEmpty)) {
            log.warn("예상 경로 생성 실패: 좌표를 알 수 없는 지점이 있습니다.");
            return Optional.empty();
        }

        LatLng origin = resolved.get(0).orElseThrow();
        LatLng destination = resolved.get(resolved.size() - 1).orElseThrow();
        List<LatLng> intermediates = resolved.subList(1, resolved.size() - 1).stream()
                .map(Optional::orElseThrow)
                .toList();

        boolean optimize = Boolean.TRUE.equals(request.optimize()) && intermediates.size() >= 2;
        List<Integer> order = optimize
                ? RouteGeometry.optimizeOrder(origin, destination, intermediates)
                : IntStream.range(0, intermediates.size()).boxed().toList();

        List<LatLng> sequence = new ArrayList<>();
        sequence.add(origin);
        order.forEach(index -> sequence.add(intermediates.get(index)));
        sequence.add(destination);

        List<RouteDto.Leg> legs = new ArrayList<>();
        int totalDistance = 0;
        long totalDuration = 0;
        for (int i = 0; i < sequence.size() - 1; i++) {
            LatLng from = sequence.get(i);
            LatLng to = sequence.get(i + 1);

            int distance = (int) Math.round(RouteGeometry.haversineMeters(from, to) * DETOUR_FACTOR);
            long duration = Math.round(distance / (ASSUMED_SPEED_KMH * 1000 / 3600));

            legs.add(new RouteDto.Leg(distance, duration, RouteGeometry.encodePolyline(List.of(from, to))));
            totalDistance += distance;
            totalDuration += duration;
        }

        return Optional.of(new RouteDto.Response(
                totalDistance, totalDuration, order, legs, RouteDto.MODE_ESTIMATED));
    }

    /** 지점별 좌표를 동시에 조회한다. 순서는 입력과 같다. */
    private List<Optional<LatLng>> resolveAll(List<RouteDto.Waypoint> waypoints) {
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<CompletableFuture<Optional<LatLng>>> futures = waypoints.stream()
                    .map(waypoint -> CompletableFuture.supplyAsync(() -> resolve(waypoint), executor))
                    .toList();
            return futures.stream().map(CompletableFuture::join).toList();
        }
    }

    private Optional<LatLng> resolve(RouteDto.Waypoint waypoint) {
        if (waypoint.latitude() != null && waypoint.longitude() != null) {
            return Optional.of(new LatLng(waypoint.latitude(), waypoint.longitude()));
        }
        if (waypoint.placeId() == null || waypoint.placeId().isBlank()) {
            return Optional.empty();
        }
        try {
            PlaceLocationResponse response = placesClient.get()
                    .uri("/v1/places/{placeId}", waypoint.placeId())
                    .header("X-Goog-Api-Key", placesApiKey)
                    .header("X-Goog-FieldMask", "location")
                    .retrieve()
                    .body(PlaceLocationResponse.class);
            if (response == null || response.location() == null
                    || response.location().latitude() == null || response.location().longitude() == null) {
                return Optional.empty();
            }
            return Optional.of(new LatLng(response.location().latitude(), response.location().longitude()));
        } catch (Exception e) {
            log.warn("장소 좌표 조회 실패 (placeId={}): {}", waypoint.placeId(), e.getMessage());
            return Optional.empty();
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record PlaceLocationResponse(Location location) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Location(Double latitude, Double longitude) {
    }
}