package com.travelplanner.server.trip;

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

    public TripStop(TripDay day, int orderIndex, String placeId) {
        this.day = day;
        this.orderIndex = orderIndex;
        this.placeId = placeId;
    }
}