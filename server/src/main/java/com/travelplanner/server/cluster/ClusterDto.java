package com.travelplanner.server.cluster;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class ClusterDto {

    private ClusterDto() {
    }

    /** 위도·경도 한 점(숙소 같은 기준점에 사용). */
    public record Point(
            @NotNull(message = "기준점 위도가 필요합니다.")
            @DecimalMin(value = "-90.0", message = "위도는 -90 ~ 90 이어야 합니다.")
            @DecimalMax(value = "90.0", message = "위도는 -90 ~ 90 이어야 합니다.")
            Double latitude,

            @NotNull(message = "기준점 경도가 필요합니다.")
            @DecimalMin(value = "-180.0", message = "경도는 -180 ~ 180 이어야 합니다.")
            @DecimalMax(value = "180.0", message = "경도는 -180 ~ 180 이어야 합니다.")
            Double longitude) {
    }

    public record Place(
            @NotBlank(message = "placeId가 필요합니다.")
            String placeId,

            @NotNull(message = "위도가 필요합니다.")
            @DecimalMin(value = "-90.0", message = "위도는 -90 ~ 90 이어야 합니다.")
            @DecimalMax(value = "90.0", message = "위도는 -90 ~ 90 이어야 합니다.")
            Double latitude,

            @NotNull(message = "경도가 필요합니다.")
            @DecimalMin(value = "-180.0", message = "경도는 -180 ~ 180 이어야 합니다.")
            @DecimalMax(value = "180.0", message = "경도는 -180 ~ 180 이어야 합니다.")
            Double longitude) {
    }

    /**
     * places: 나눌 장소들(위치 포함). dayCount: 여행 일수.
     * lodging: 선택. 있으면 1일차를 숙소에서 가까운 묶음으로 정한다(없으면 첫 번째 장소 기준).
     * endPoint: 선택. 있으면 마지막 날을 이 지점(예: 출발 공항)에서 가까운 묶음으로 정한다.
     *   일차 순서는 "시작 지점 → 각 묶음 → 끝 지점"의 이동 거리가 가장 짧아지도록 정한다.
     * minPerDay / maxPerDay: 선택. 하루에 담을 장소 수의 최소·최대.
     *   안 보내면 최소는 2곳(장소가 일수의 2배보다 적으면 1곳), 최대는 올림(장소 수 ÷ 일수 × 1.5)로 정한다.
     */
    public record Request(
            @NotNull(message = "장소 목록이 필요합니다.")
            @Size(min = 1, max = 100, message = "장소는 1~100곳까지 가능합니다.")
            List<@Valid Place> places,

            @NotNull(message = "일수가 필요합니다.")
            @Min(value = 1, message = "일수는 1 이상이어야 합니다.")
            @Max(value = 30, message = "일수는 30 이하여야 합니다.")
            Integer dayCount,

            @Valid
            Point lodging,

            @Min(value = 1, message = "하루 최소 장소 수는 1 이상이어야 합니다.")
            @Max(value = 100, message = "하루 최소 장소 수는 100 이하여야 합니다.")
            Integer minPerDay,

            @Min(value = 1, message = "하루 최대 장소 수는 1 이상이어야 합니다.")
            @Max(value = 100, message = "하루 최대 장소 수는 100 이하여야 합니다.")
            Integer maxPerDay,

            @Valid
            Point endPoint) {
    }

    /** 하루 일정 묶음. 일차 안의 방문 순서는 아직 정해지지 않았다(경로 최적화 단계에서 정한다). */
    public record Day(int dayNumber, List<String> placeIds) {
    }

    /**
     * days: 일차별 장소 묶음(일차 번호 순).
     * explainedRatio: 0~1 참고 지표. 군집으로 나눠서 줄어든 분산의 비율이고, 1에 가까울수록 지리적으로 뚜렷하게 나뉜 것이다.
     * 장소가 한 덩어리로 모여 있어도 꽤 높게 나올 수 있어서(실측 약 0.77), 좁은 지역을 판별하는 용도로는 쓰지 않는다.
     */
    public record Response(List<Day> days, double explainedRatio) {
    }
}
