package com.travelplanner.server.trip;

import java.time.LocalDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class TripDto {

    private TripDto() {
    }

    // ===== 요청 =====

    public record SaveRequest(
            @NotBlank(message = "제목을 입력해 주세요.")
            @Size(max = 100, message = "제목은 100자 이하로 입력해 주세요.")
            String title,

            @NotNull(message = "일차 목록이 필요합니다.")
            @Size(min = 1, max = 30, message = "일차는 1~30개까지 가능합니다.")
            List<@Valid DayRequest> days) {
    }

    public record DayRequest(
            @Min(value = 1, message = "일차 번호는 1 이상이어야 합니다.")
            int dayNumber,

            @NotNull(message = "장소 목록이 필요합니다.")
            @Size(max = 50, message = "하루 장소는 최대 50개까지 가능합니다.")
            List<@NotBlank String> placeIds) {
    }

    // ===== 응답 =====

    /** 조회 시점에 Google에서 가져온 장소 정보. 조회에 실패하면 name 등은 null. */
    public record PlaceView(
            String placeId,
            String name,
            String address,
            Double latitude,
            Double longitude) {
    }

    public record StopView(int order, PlaceView place) {
    }

    public record DayView(int dayNumber, List<StopView> stops) {
    }

    public record Detail(
            Long id,
            String title,
            LocalDateTime updatedAt,
            List<DayView> days) {
    }
}