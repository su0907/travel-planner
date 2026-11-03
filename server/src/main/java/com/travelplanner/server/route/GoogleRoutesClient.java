package com.travelplanner.server.route;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.IntStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * 구글 Routes API 호출. 경로를 못 구하면 다음 순서로 대체한다.
 * <ol>
 *   <li>DRIVE (자동차)</li>
 *   <li>WALK (도보)</li>
 *   <li>ESTIMATED (직선 거리 기반 예상 경로, {@link EstimatedRouteBuilder})</li>
 * </ol>
 * 서버 오류(5xx)·연결 오류는 같은 수단으로 짧게 재시도한 뒤 다음 수단으로 넘어간다.
 * 인증·쿼터 문제(401/403/429)는 대체해도 해결되지 않으므로 바로 오류로 돌려준다.
 */
@Component
public class GoogleRoutesClient {

    private static final Logger log = LoggerFactory.getLogger(GoogleRoutesClient.class);

    private static final MediaType JSON_UTF8 =
            new MediaType("application", "json", StandardCharsets.UTF_8);

    private static final String FIELD_MASK = String.join(",",
            "routes.duration",
            "routes.distanceMeters",
            "routes.optimizedIntermediateWaypointIndex",
            "routes.legs.duration",
            "routes.legs.distanceMeters",
            "routes.legs.polyline.encodedPolyline");

    /** 구글에 시도하는 이동 수단, 우선순위 순. */
    private static final List<String> GOOGLE_MODES = List.of(RouteDto.MODE_DRIVE, RouteDto.MODE_WALK);

    private static final int MAX_ATTEMPTS = 3;
    private static final long RETRY_BACKOFF_MILLIS = 300;
    private static final int CONNECT_TIMEOUT_MILLIS = 5_000;
    private static final int READ_TIMEOUT_MILLIS = 15_000;

    private final RestClient restClient;
    private final String apiKey;
    private final boolean forceEstimate;
    private final EstimatedRouteBuilder estimatedRouteBuilder;

    public GoogleRoutesClient(
            @Value("${google.routes.base-url}") String baseUrl,
            @Value("${google.routes.api-key}") String apiKey,
            @Value("${google.routes.force-estimate:false}") boolean forceEstimate,
            EstimatedRouteBuilder estimatedRouteBuilder) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(CONNECT_TIMEOUT_MILLIS);
        requestFactory.setReadTimeout(READ_TIMEOUT_MILLIS);

        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(requestFactory).build();
        this.apiKey = apiKey;
        this.forceEstimate = forceEstimate;
        this.estimatedRouteBuilder = estimatedRouteBuilder;
    }

    public RouteDto.Response computeRoutes(RouteDto.Request request) {
        int intermediateCount = request.intermediates() == null ? 0 : request.intermediates().size();

        GoogleCallFailure firstFailure = null;
        boolean fatal = false;

        if (forceEstimate) {
            // 테스트·시연용 스위치: 구글을 호출하지 않고 바로 예상 경로로 간다.
            log.info("google.routes.force-estimate=true: 구글 호출 없이 예상 경로를 만듭니다.");
        } else {
            for (String mode : GOOGLE_MODES) {
                try {
                    GoogleResponse response = callGoogle(request, mode);
                    if (response != null && response.routes() != null && !response.routes().isEmpty()) {
                        return toResponse(response.routes().get(0), intermediateCount, mode);
                    }
                    log.warn("Google Routes 응답에 경로가 없습니다 (mode={}).", mode);
                    if (firstFailure == null) {
                        firstFailure = new GoogleCallFailure(HttpStatus.NOT_FOUND,
                                "경로를 찾을 수 없습니다. 장소 입력을 확인해 주세요.", false);
                    }
                } catch (GoogleCallFailure failure) {
                    log.warn("Google Routes 호출 실패 (mode={}): {}", mode, failure.getMessage());
                    if (firstFailure == null) {
                        firstFailure = failure;
                    }
                    if (failure.fatal) {
                        fatal = true;
                        break;
                    }
                }
            }
        }

        if (!fatal) {
            Optional<RouteDto.Response> estimated = estimatedRouteBuilder.build(request);
            if (estimated.isPresent()) {
                return estimated.get();
            }
        }

        if (firstFailure == null) {
            // force-estimate 인데 좌표를 못 구한 경우
            throw new RouteException(HttpStatus.NOT_FOUND, "예상 경로를 만들 수 없습니다. 장소 좌표를 확인해 주세요.");
        }
        throw new RouteException(firstFailure.status, firstFailure.getMessage());
    }

    /**
     * 한 이동 수단으로 구글을 호출한다. 5xx·연결 오류는 MAX_ATTEMPTS 번까지 재시도한다.
     *
     * @return 구글 응답 (본문이 비어 있으면 null)
     * @throws GoogleCallFailure 재시도 후에도 실패했을 때
     */
    private GoogleResponse callGoogle(RouteDto.Request request, String mode) {
        Map<String, Object> body = buildBody(request, mode);

        for (int attempt = 1; ; attempt++) {
            try {
                return restClient.post()
                        .uri("/directions/v2:computeRoutes")
                        .contentType(JSON_UTF8)
                        .header("X-Goog-Api-Key", apiKey)
                        .header("X-Goog-FieldMask", FIELD_MASK)
                        .body(body)
                        .retrieve()
                        .body(GoogleResponse.class);
            } catch (RestClientResponseException e) {
                int code = e.getStatusCode().value();
                String message = "Google Routes API 오류 (" + code + "): " + e.getResponseBodyAsString();

                boolean authOrQuota = code == 401 || code == 403 || code == 429;
                if (authOrQuota) {
                    throw new GoogleCallFailure(HttpStatus.BAD_GATEWAY, message, true);
                }
                if (code >= 500 && attempt < MAX_ATTEMPTS) {
                    pause(attempt);
                    continue;
                }
                throw new GoogleCallFailure(HttpStatus.BAD_GATEWAY, message, false);
            } catch (RestClientException e) {
                if (attempt < MAX_ATTEMPTS) {
                    pause(attempt);
                    continue;
                }
                throw new GoogleCallFailure(HttpStatus.BAD_GATEWAY,
                        "Google Routes API에 연결할 수 없습니다: " + e.getMessage(), false);
            }
        }
    }

    private void pause(int attempt) {
        try {
            Thread.sleep(RETRY_BACKOFF_MILLIS * attempt);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GoogleCallFailure(HttpStatus.BAD_GATEWAY, "경로 요청이 중단되었습니다.", true);
        }
    }

    private Map<String, Object> buildBody(RouteDto.Request request, String mode) {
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

        body.put("travelMode", mode);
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

    private RouteDto.Response toResponse(GoogleRoute route, int intermediateCount, String mode) {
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

        return new RouteDto.Response(totalDistance, totalDuration, order, legs, mode);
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

    /** 구글 호출 실패를 대체 로직으로 전달하기 위한 내부용 예외. fatal 이면 대체하지 않는다. */
    private static final class GoogleCallFailure extends RuntimeException {

        private static final long serialVersionUID = 1L;

        private final HttpStatus status;
        private final boolean fatal;

        private GoogleCallFailure(HttpStatus status, String message, boolean fatal) {
            super(message);
            this.status = status;
            this.fatal = fatal;
        }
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