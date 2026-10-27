package com.travelplanner.server.place;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.travelplanner.server.route.RouteException;

@Component
public class GooglePlacesClient {

    private static final MediaType JSON_UTF8 =
            new MediaType("application", "json", StandardCharsets.UTF_8);

    /** 필요한 필드만 요청해서 응답 크기와 요금을 줄인다. */
    private static final String FIELD_MASK =
            "places.id,places.displayName,places.formattedAddress,places.location";

    // 기본 검색 중심: 오키나와 본섬 (반경 최대 50km)
    private static final double DEFAULT_LATITUDE = 26.3344;
    private static final double DEFAULT_LONGITUDE = 127.8;
    private static final double BIAS_RADIUS_METERS = 50000.0;

    private static final String DEFAULT_LANGUAGE = "ko";
    private static final int DEFAULT_MAX_RESULTS = 10;

    private final RestClient restClient;
    private final String apiKey;

    public GooglePlacesClient(
            @Value("${google.places.base-url}") String baseUrl,
            @Value("${google.places.api-key}") String apiKey) {
        this.restClient = RestClient.builder().baseUrl(baseUrl).build();
        this.apiKey = apiKey;
    }

    public PlaceDto.SearchResponse searchText(PlaceDto.SearchRequest request) {
        Map<String, Object> body = buildBody(request);

        GoogleSearchResponse googleResponse;
        try {
            googleResponse = restClient.post()
                    .uri("/v1/places:searchText")
                    .contentType(JSON_UTF8)
                    .header("X-Goog-Api-Key", apiKey)
                    .header("X-Goog-FieldMask", FIELD_MASK)
                    .body(body)
                    .retrieve()
                    .body(GoogleSearchResponse.class);
        } catch (RestClientResponseException e) {
            throw new RouteException(HttpStatus.BAD_GATEWAY,
                    "Google Places API 오류 (" + e.getStatusCode().value() + "): " + e.getResponseBodyAsString());
        } catch (RestClientException e) {
            throw new RouteException(HttpStatus.BAD_GATEWAY,
                    "Google Places API에 연결할 수 없습니다: " + e.getMessage());
        }

        // 검색 결과가 없으면 Google은 {} 를 돌려준다. 오류가 아니라 빈 목록으로 처리한다.
        if (googleResponse == null || googleResponse.places() == null) {
            return new PlaceDto.SearchResponse(List.of());
        }

        List<PlaceDto.PlaceResult> results = googleResponse.places().stream()
                .filter(place -> place.id() != null && place.location() != null
                        && place.location().latitude() != null && place.location().longitude() != null)
                .map(place -> new PlaceDto.PlaceResult(
                        place.id(),
                        place.displayName() == null ? null : place.displayName().text(),
                        place.formattedAddress(),
                        place.location().latitude(),
                        place.location().longitude()))
                .toList();

        return new PlaceDto.SearchResponse(results);
    }

    private Map<String, Object> buildBody(PlaceDto.SearchRequest request) {
        double latitude = request.latitude() != null ? request.latitude() : DEFAULT_LATITUDE;
        double longitude = request.longitude() != null ? request.longitude() : DEFAULT_LONGITUDE;
        String language = (request.languageCode() == null || request.languageCode().isBlank())
                ? DEFAULT_LANGUAGE
                : request.languageCode();
        int maxResults = request.maxResults() != null ? request.maxResults() : DEFAULT_MAX_RESULTS;

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("textQuery", request.query());
        body.put("languageCode", language);
        body.put("maxResultCount", maxResults);
        body.put("locationBias", Map.of("circle", Map.of(
                "center", Map.of("latitude", latitude, "longitude", longitude),
                "radius", BIAS_RADIUS_METERS)));
        return body;
    }

    // ===== Google Places API 응답 형식 (필요한 필드만) =====

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleSearchResponse(List<GooglePlace> places) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePlace(
            String id,
            GoogleText displayName,
            String formattedAddress,
            GoogleLocation location) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleText(String text, String languageCode) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GoogleLocation(Double latitude, Double longitude) {
    }
}