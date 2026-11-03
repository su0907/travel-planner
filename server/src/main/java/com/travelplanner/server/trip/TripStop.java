package com.travelplanner.server.trip;

import java.time.LocalTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 방문 장소. Google 약관상 장기 저장이 허용되는 placeId만 저장한다.
 * 이름·주소·좌표는 조회 시점에 Place Details API로 가져온다.
 */
@Entity
@Table(name = "trip_stop")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TripStop {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "day_id")
    private TripDay day;

    @Column(nullable = false)
    private int orderIndex;

    @Column(nullable = false, length = 255)
    private String placeId;

    /** 이 장소에서 머무는 시간(분). 비어 있으면 아직 정해지지 않은 것. */
    private Integer dwellMinutes;

    /** 도착 시각(목적지 현지 시각). 일정 계산 결과 또는 사용자가 지정한 값. */
    private LocalTime arrivalTime;

    /** 출발 시각(목적지 현지 시각). */
    private LocalTime departureTime;

    /** 사용자가 위치·시각을 고정한 장소인지. 재생성 때 건드리지 않는다. 비어 있으면 고정 아님. */
    private Boolean fixed;

    /** 장소를 추가한 주체. USER 또는 AI. 비어 있으면 USER로 본다. */
    @Column(length = 10)
    private String source;

    public TripStop(TripDay day, int orderIndex, String placeId) {
        this.day = day;
        this.orderIndex = orderIndex;
        this.placeId = placeId;
    }

    /** 장소별 계획 정보를 한 번에 채운다. */
    public void applyPlan(Integer dwellMinutes, LocalTime arrivalTime, LocalTime departureTime,
                          boolean fixed, String source) {
        this.dwellMinutes = dwellMinutes;
        this.arrivalTime = arrivalTime;
        this.departureTime = departureTime;
        this.fixed = fixed;
        this.source = source;
    }

    public boolean isFixed() {
        return Boolean.TRUE.equals(fixed);
    }
}