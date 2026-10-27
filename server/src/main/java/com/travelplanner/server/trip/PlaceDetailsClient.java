package com.travelplanner.server.trip;

import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** placeId로 장소 이름·주소·좌표를 조회한다 (Places API (New) Place Details). */
@Component
public class PlaceDetailsClient {

    private static final Logger log = LoggerFactory.getLogger(PlaceDetailsClient.class);
    private static final String FIELD_MASK = "id,displayName,formattedAddress,location";
    private static final String LANGUAGE = "ko";

    private final RestClient restClient;
    private final String apiKey;

    public PlaceDetailsClient(
            @Value("${google.places.base-url}") String baseUrl,
            @Value("${google.places.api-key}") String apiKey) {
        this.restClient = RestClient.builder().baseUrl(baseUrl).build();
        this.apiKey = apiKey;
    }

    public Optional<TripDto.PlaceView> find(String placeId) {
        try {
            GooglePlace place = restClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/v1/places/{placeId}")
                            .queryParam("languageCode", LANGUAGE)
                            .build(placeId))
                    .header("X-Goog-Api-Key", apiKey)
                    .header("X-Goog-FieldMask", FIELD_MASK)
                    .retrieve()
                    .body(GooglePlace.class);

            if (place == null) {
                return Optional.empty();
            }

            String name = place.displayName() == null ? null : place.displayName().text();
            Double lat = place.location() == null ? null : place.location().latitude();
            Double lng = place.location() == null ? null : place.location().longitude();

            return Optional.of(new TripDto.PlaceView(
                    placeId, name, place.formattedAddress(), lat, lng));
        } catch (RestClientException e) {
            log.warn("Place Details 조회 실패 (placeId={}): {}", placeId, e.getMessage());
            return Optional.empty();
        }
    }

    // ===== Google 응답 형식 (필요한 필드만) =====

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePlace(
            String id,
            DisplayName displayName,
            String formattedAddress,
            Location location) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record DisplayName(String text) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Location(Double latitude, Double longitude) {
    }
}