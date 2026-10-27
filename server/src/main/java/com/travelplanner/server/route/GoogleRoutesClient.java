package com.travelplanner.server.route;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@Component
public class GoogleRoutesClient {

    private static final MediaType JSON_UTF8 =
            new MediaType("application", "json", StandardCharsets.UTF_8);

    private static final String FIELD_MASK = String.join(",",
            "routes.duration",
            "routes.distanceMeters",
            "routes.optimizedIntermediateWaypointIndex",
            "routes.legs.duration",
            "routes.legs.distanceMeters",
            "routes.legs.polyline.encodedPolyline");

    private final RestClient restClient;
    private final String apiKey;

    public GoogleRoutesClient(
            @Value("${google.routes.base-url}") String baseUrl,
            @Value("${google.routes.api-key}") String apiKey) {
        this.restClient = RestClient.builder().baseUrl(baseUrl).build();
        this.apiKey = apiKey;
    }

    public RouteDto.Response computeRoutes(RouteDto.Request request) {
        Map<String, Object> body = buildBody(request);
        int intermediateCount = request.intermediates() == null ? 0 : request.intermediates().size();

        GoogleResponse googleResponse;
        try {
            googleResponse = restClient.post()
                    .uri("/directions/v2:computeRoutes")
                    .contentType(JSON_UTF8)
                    .header("X-Goog-Api-Key", apiKey)
                    .header("X-Goog-FieldMask", FIELD_MASK)
                    .body(body)
                    .retrieve()
                    .body(GoogleResponse.class);
        } catch (RestClientResponseException e) {
            throw new RouteException(HttpStatus.BAD_GATEWAY,
                    "Google Routes API 오류 (" + e.getStatusCode().value() + "): " + e.getResponseBodyAsString());
        } catch (RestClientException e) {
            throw new RouteException(HttpStatus.BAD_GATEWAY,
                    "Google Routes API에 연결할 수 없습니다: " + e.getMessage());
        }

        if (googleResponse == null || googleResponse.routes() == null || googleResponse.routes().isEmpty()) {
            throw new RouteException(HttpStatus.NOT_FOUND, "경로를 찾을 수 없습니다. 장소 입력을 확인해 주세요.");
        }

        return toResponse(googleResponse.routes().get(0), intermediateCount);
    }

    private Map<String, Object> buildBody(RouteDto.Request request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("origin", toGoogleWaypoint(request.origin()));
        body.put("destination", toGoogleWaypoint(request.destination()));

        boolean optimize = Boolean.TRUE.equals(request.optimize());

        List<RouteDto.Waypoint> intermediates = request.intermediates();
        if (intermediates != null && !intermediates.isEmpty()) {
            body.put("intermediates", intermediates.stream().map(this::toGoogleWaypoint).toList());
            // 요청이 있고 경유지가 2개 이상일 때만 방문 순서를 최적화한다.
            if (optimize && intermediates.size() >= 2) {
                body.put("optimizeWaypointOrder", true);
            }
        }

        body.put("travelMode", "DRIVE");
        return body;
    }

    private Map<String, Object> toGoogleWaypoint(RouteDto.Waypoint waypoint) {
        if (waypoint.placeId() != null && !waypoint.placeId().isBlank()) {
            return Map.of("placeId", waypoint.placeId());
        }
        if (waypoint.latitude() != null && waypoint.longitude() != null) {
            return Map.of("location", Map.of("latLng", Map.of(
                    "latitude", waypoint.latitude(),
                    "longitude", waypoint.longitude())));
        }
        return Map.of("address", waypoint.address());
    }

    private RouteDto.Response toResponse(GoogleRoute route, int intermediateCount) {
        List<RouteDto.Leg> legs = route.legs() == null
                ? List.of()
                : route.legs().stream()
                .map(leg -> new RouteDto.Leg(
                        leg.distanceMeters() == null ? 0 : leg.distanceMeters(),
                        parseSeconds(leg.duration()),
                        leg.polyline() == null ? null : leg.polyline().encodedPolyline()))
                .toList();

        int totalDistance = route.distanceMeters() != null
                ? route.distanceMeters()
                : legs.stream().mapToInt(RouteDto.Leg::distanceMeters).sum();
        long totalDuration = route.duration() != null
                ? parseSeconds(route.duration())
                : legs.stream().mapToLong(RouteDto.Leg::durationSeconds).sum();

        List<Integer> order = normalizeOrder(route.optimizedIntermediateWaypointIndex(), intermediateCount);

        return new RouteDto.Response(totalDistance, totalDuration, order, legs);
    }

    /**
     * Google이 준 방문 순서가 올바르지 않으면(없음, 개수 불일치, 음수 등)
     * 입력한 경유지 순서 그대로(0, 1, 2, ...)를 돌려준다.
     */
    private List<Integer> normalizeOrder(List<Integer> googleOrder, int count) {
        boolean valid = googleOrder != null
                && googleOrder.size() == count
                && googleOrder.stream().allMatch(index -> index != null && index >= 0 && index < count);
        if (valid) {
            return googleOrder;
        }
        return IntStream.range(0, count).boxed().toList();
    }

    /** Google은 시간을 "780s" 형태의 문자열로 준다. */
    private long parseSeconds(String duration) {
        if (duration == null || duration.isBlank()) {
            return 0;
        }
        String number = duration.endsWith("s") ? duration.substring(0, duration.length() - 1) : duration;
        return Math.round(Double.parseDouble(number));
    }

    // ===== Google Routes API 응답 형식 (필요한 필드만) =====

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleResponse(List<GoogleRoute> routes) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleRoute(
            String duration,
            Integer distanceMeters,
            List<Integer> optimizedIntermediateWaypointIndex,
            List<GoogleLeg> legs) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleLeg(String duration, Integer distanceMeters, GooglePolyline polyline) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePolyline(String encodedPolyline) {
    }
}