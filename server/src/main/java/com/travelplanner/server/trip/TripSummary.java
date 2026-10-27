package com.travelplanner.server.trip;

import java.time.LocalDateTime;

/** 여행 목록에 보여 줄 요약 정보. */
public record TripSummary(
        Long id,
        String title,
        LocalDateTime updatedAt,
        Long dayCount,
        Long stopCount) {
}