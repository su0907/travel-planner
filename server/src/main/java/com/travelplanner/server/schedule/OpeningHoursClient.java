package com.travelplanner.server.schedule;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * placeId로 장소의 영업시간을 조회한다 (Places API (New) Place Details).
 *
 * <p>영업시간은 구글 약관상 저장하지 않고, 확인할 때마다 조회한다.
 * 서버 오류(5xx)·연결 오류는 짧게 재시도하고, 그래도 안 되면 빈 값을 돌려준다
 * (한 장소 때문에 전체 확인이 실패하지 않도록 호출한 쪽에서 "정보 없음"으로 처리한다).
 */
@Component
public class OpeningHoursClient {

    private static final Logger log = LoggerFactory.getLogger(OpeningHoursClient.class);

    private static final String FIELD_MASK = "id,displayName,businessStatus,regularOpeningHours";
    private static final String LANGUAGE = "ko";

    private static final int MAX_ATTEMPTS = 3;
    private static final long RETRY_BACKOFF_MILLIS = 300;
    private static final int CONNECT_TIMEOUT_MILLIS = 5_000;
    private static final int READ_TIMEOUT_MILLIS = 10_000;

    /**
     * 조회한 장소 정보.
     *
     * @param businessStatus OPERATIONAL, CLOSED_TEMPORARILY, CLOSED_PERMANENTLY 등. 모르면 null.
     * @param hours          영업시간. 정보가 없으면 null.
     */
    public record PlaceHours(String name, String businessStatus, OpeningHours hours) {
    }

    private final RestClient restClient;
    private final String apiKey;

    public OpeningHoursClient(
            @Value("${google.places.base-url}") String baseUrl,
            @Value("${google.places.api-key}") String apiKey) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(CONNECT_TIMEOUT_MILLIS);
        requestFactory.setReadTimeout(READ_TIMEOUT_MILLIS);

        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(requestFactory).build();
        this.apiKey = apiKey;
    }

    /** @return 조회에 실패하면 빈 값 */
    public Optional<PlaceHours> find(String placeId) {
        for (int attempt = 1; ; attempt++) {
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

                return place == null ? Optional.empty() : Optional.of(toPlaceHours(place));
            } catch (RestClientResponseException e) {
                int code = e.getStatusCode().value();
                if (code >= 500 && attempt < MAX_ATTEMPTS) {
                    if (!pause(attempt)) {
                        return Optional.empty();
                    }
                    continue;
                }
                log.warn("영업시간 조회 실패 (placeId={}, status={}): {}", placeId, code, e.getMessage());
                return Optional.empty();
            } catch (RestClientException e) {
                if (attempt < MAX_ATTEMPTS) {
                    if (!pause(attempt)) {
                        return Optional.empty();
                    }
                    continue;
                }
                log.warn("영업시간 조회 실패 (placeId={}): {}", placeId, e.getMessage());
                return Optional.empty();
            }
        }
    }

    private boolean pause(int attempt) {
        try {
            Thread.sleep(RETRY_BACKOFF_MILLIS * attempt);
            return true;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private PlaceHours toPlaceHours(GooglePlace place) {
        String name = place.displayName() == null ? null : place.displayName().text();

        OpeningHours hours = null;
        if (place.regularOpeningHours() != null && place.regularOpeningHours().periods() != null) {
            List<OpeningHours.Period> periods = place.regularOpeningHours().periods().stream()
                    .filter(Objects::nonNull)
                    .map(period -> new OpeningHours.Period(toMoment(period.open()), toMoment(period.close())))
                    .toList();
            hours = OpeningHours.fromPeriods(periods);
        }
        return new PlaceHours(name, place.businessStatus(), hours);
    }

    private static OpeningHours.Moment toMoment(GooglePoint point) {
        if (point == null) {
            return null;
        }
        return new OpeningHours.Moment(zeroIfNull(point.day()), zeroIfNull(point.hour()), zeroIfNull(point.minute()));
    }

    private static int zeroIfNull(Integer value) {
        return value == null ? 0 : value;
    }

    // ===== Google 응답 형식 (필요한 필드만) =====

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePlace(
            String id,
            DisplayName displayName,
            String businessStatus,
            RegularOpeningHours regularOpeningHours) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record DisplayName(String text) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RegularOpeningHours(List<GooglePeriod> periods) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePeriod(GooglePoint open, GooglePoint close) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GooglePoint(Integer day, Integer hour, Integer minute) {
    }
}