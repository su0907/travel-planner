package com.travelplanner.server.place;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public final class PlaceDto {

    private PlaceDto() {
    }

    /**
     * query: 검색어 (예: "슈리성", "首里城", "Shuri Castle")
     * languageCode: 결과 언어 (기본 "ko")
     * latitude/longitude: 검색 중심 좌표 (없으면 오키나와 중심)
     * maxResults: 최대 결과 수 (기본 10, 최대 20)
     */
    public record SearchRequest(
            @NotBlank(message = "검색어를 입력해 주세요.") String query,
            String languageCode,
            Double latitude,
            Double longitude,
            @Min(1) @Max(20) Integer maxResults) {
    }

    public record PlaceResult(
            String placeId,
            String name,
            String address,
            double latitude,
            double longitude) {
    }

    public record SearchResponse(List<PlaceResult> places) {
    }
}