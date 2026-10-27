package com.travelplanner.server.route;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class RouteDto {

    private RouteDto() {
    }

    /** 경유지·출발지·도착지. placeId, 좌표, 주소 중 하나는 있어야 한다. */
    public record Waypoint(String address, String placeId, Double latitude, Double longitude) {

        @AssertTrue(message = "placeId, 좌표(latitude/longitude), address 중 하나는 필요합니다.")
        public boolean isUsable() {
            boolean hasPlaceId = placeId != null && !placeId.isBlank();
            boolean hasCoordinates = latitude != null && longitude != null;
            boolean hasAddress = address != null && !address.isBlank();
            return hasPlaceId || hasCoordinates || hasAddress;
        }
    }

    public record Request(
            @NotNull @Valid Waypoint origin,
            @NotNull @Valid Waypoint destination,
            @Size(max = 25, message = "경유지는 최대 25개까지 가능합니다.") List<@Valid Waypoint> intermediates) {
    }

    /** 출발지부터 도착지까지 한 구간(leg)의 정보. */
    public record Leg(int distanceMeters, long durationSeconds, String encodedPolyline) {
    }

    /**
     * optimizedOrder: 입력한 경유지 인덱스를 최적 방문 순서로 나열한 값.
     * 예) [2, 0, 1] 이면 방문 순서는 경유지 2번 → 0번 → 1번.
     */
    public record Response(
            int totalDistanceMeters,
            long totalDurationSeconds,
            List<Integer> optimizedOrder,
            List<Leg> legs) {
    }
}