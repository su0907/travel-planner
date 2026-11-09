package com.travelplanner.server.schedule;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

public final class ScheduleDto {

    /** 영업 상태. 응답의 status 에 이 값 중 하나가 들어간다. */
    public static final String STATUS_OPEN = "OPEN";
    public static final String STATUS_CLOSES_DURING_VISIT = "CLOSES_DURING_VISIT";
    public static final String STATUS_CLOSED = "CLOSED";
    public static final String STATUS_UNKNOWN = "UNKNOWN";

    private ScheduleDto() {
    }

    // ===== 요청 =====

    /**
     * 일정이 영업시간과 맞는지 확인하는 요청.
     *
     * <ul>
     *   <li>startDate: 1일차 날짜 (yyyy-MM-dd, 목적지 현지 날짜). 요일 판단에 쓴다.</li>
     *   <li>dayStartTime: 하루 시작 시각 (HH:mm). 생략하면 09:00.</li>
     *   <li>defaultDwellMinutes: 장소별 체류 시간을 따로 안 정했을 때 쓰는 값(분). 생략하면 60.</li>
     * </ul>
     */
    public record ValidateRequest(
            @NotBlank(message = "시작 날짜(startDate)가 필요합니다.")
            String startDate,

            String dayStartTime,

            @Min(value = 1, message = "기본 체류 시간은 1분 이상이어야 합니다.")
            @Max(value = 1440, message = "기본 체류 시간은 1440분(24시간) 이하여야 합니다.")
            Integer defaultDwellMinutes,

            @NotNull(message = "일차 목록이 필요합니다.")
            @Size(min = 1, max = 30, message = "일차는 1~30개까지 가능합니다.")
            List<@Valid Day> days) {
    }

    /**
     * 하루 일정. stops 는 방문 순서대로.
     * legDurationsSeconds: 장소 사이 이동 시간(초), 크기는 장소 수 - 1.
     * 앱이 이미 경로를 구했다면 그 값을 보내면 서버가 경로를 다시 계산하지 않는다.
     * 생략하면 서버가 경로를 계산한다.
     */
    public record Day(
            @Min(value = 1, message = "일차 번호는 1 이상이어야 합니다.")
            @Max(value = 1000, message = "일차 번호가 너무 큽니다.")
            int dayNumber,

            @NotNull(message = "장소 목록이 필요합니다.")
            @Size(max = 50, message = "하루 장소는 최대 50개까지 가능합니다.")
            List<@Valid Stop> stops,

            List<@NotNull @PositiveOrZero Long> legDurationsSeconds) {
    }

    public record Stop(
            @NotBlank(message = "장소 placeId가 필요합니다.")
            String placeId,

            @Min(value = 1, message = "체류 시간은 1분 이상이어야 합니다.")
            @Max(value = 1440, message = "체류 시간은 1440분(24시간) 이하여야 합니다.")
            Integer dwellMinutes) {
    }

    // ===== 응답 =====

    /**
     * status: OPEN(영업 중) / CLOSES_DURING_VISIT(머무는 중에 마감) / CLOSED(영업 안 함) / UNKNOWN(정보 없음).
     * date, arrivalTime, departureTime: 목적지 현지 날짜·시각. 늦게까지 이어지면 date 가 다음 날이 될 수 있다.
     * hoursText: 도착한 날의 영업시간. 예) "09:00~18:00", "휴무", "24시간 영업". 정보가 없으면 null.
     * weeklyHours: 월~일 요일별 영업시간(7개). 예) "월 09:00~18:00". 정보가 없으면 null.
     * minutesUntilClose: 도착 시각부터 마감까지 남은 분. 24시간 영업이거나 모르면 null.
     */
    public record StopResult(
            String placeId,
            String name,
            String date,
            String arrivalTime,
            String departureTime,
            String status,
            String hoursText,
            List<String> weeklyHours,
            Integer minutesUntilClose,
            String message) {
    }

    public record DayResult(int dayNumber, String date, List<StopResult> stops) {
    }

    public record Summary(int open, int closesDuringVisit, int closed, int unknown) {
    }

    public record ValidateResponse(String startDate, Summary summary, List<DayResult> days) {
    }
}