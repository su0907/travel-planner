package com.travelplanner.server.trip;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class TripDto {

    private TripDto() {
    }

    // ===== 요청 =====

    /**
     * 여행 저장 요청. title 과 days 외의 값은 모두 선택이다.
     * 수정(PUT)은 통째로 바꾸므로, 보내지 않은 선택 값은 비워진다.
     */
    public record SaveRequest(
            @NotBlank(message = "제목을 입력해 주세요.")
            @Size(max = 100, message = "제목은 100자 이하로 입력해 주세요.")
            String title,

            @NotNull(message = "일차 목록이 필요합니다.")
            @Size(min = 1, max = 31, message = "일차는 1~30개까지 가능합니다(일차 번호 0은 일차에 배정하지 않은 장소 보관함).")
            List<@Valid DayRequest> days,

            @Size(max = 100, message = "목적지는 100자 이하로 입력해 주세요.")
            String destination,

            LocalDate startDate,

            @Pattern(regexp = "DRIVE|WALK|TRANSIT",
                    message = "이동 수단은 DRIVE, WALK, TRANSIT 중 하나여야 합니다.")
            String travelMode,

            @Size(max = 255, message = "숙소 placeId가 너무 깁니다.")
            String lodgingPlaceId,

            @Size(max = 64, message = "시간대가 너무 깁니다.")
            String timeZone,

            LocalTime arrivalTime,

            LocalTime departureTime,

            @Size(max = 255, message = "공항 placeId가 너무 깁니다.")
            String airportPlaceId,

            @Size(max = 255, message = "출발 공항 placeId가 너무 깁니다.")
            String departureAirportPlaceId) {
    }

    /**
     * 하루 일정. placeIds(장소 ID만) 또는 stops(장소별 정보 포함) 중 하나만 보낸다.
     * 장소별 시간·고정 여부를 저장하려면 stops 를 쓴다.
     */
    public record DayRequest(
            @Min(value = 0, message = "일차 번호는 0 이상이어야 합니다(0 = 아직 일차에 배정하지 않은 장소).")
            int dayNumber,

            @Size(max = 50, message = "하루 장소는 최대 50개까지 가능합니다.")
            List<@NotBlank String> placeIds,

            @Size(max = 50, message = "하루 장소는 최대 50개까지 가능합니다.")
            List<@Valid StopRequest> stops,

            @Size(max = 255, message = "숙소 placeId가 너무 깁니다.")
            String lodgingPlaceId) {
    }

    public record StopRequest(
            @NotBlank(message = "장소 placeId가 필요합니다.")
            String placeId,

            @Min(value = 1, message = "체류 시간은 1분 이상이어야 합니다.")
            @Max(value = 1440, message = "체류 시간은 1440분(24시간) 이하여야 합니다.")
            Integer dwellMinutes,

            LocalTime arrivalTime,

            LocalTime departureTime,

            Boolean fixed,

            @Pattern(regexp = "USER|AI", message = "출처는 USER 또는 AI 여야 합니다.")
            String source) {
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

    public record StopView(
            int order,
            PlaceView place,
            Integer dwellMinutes,
            LocalTime arrivalTime,
            LocalTime departureTime,
            boolean fixed,
            String source) {
    }

    /** lodgingPlace: 그날 밤 숙소. 정하지 않았으면 null. */
    public record DayView(int dayNumber, PlaceView lodgingPlace, List<StopView> stops) {
    }

    public record Detail(
            Long id,
            String title,
            LocalDateTime updatedAt,
            String destination,
            LocalDate startDate,
            String travelMode,
            String lodgingPlaceId,
            String timeZone,
            LocalTime arrivalTime,
            LocalTime departureTime,
            PlaceView airportPlace,
            PlaceView departureAirportPlace,
            List<DayView> days) {
    }
}
