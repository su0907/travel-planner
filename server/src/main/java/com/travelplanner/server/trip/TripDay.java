package com.travelplanner.server.trip;

import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "trip_day")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TripDay {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "trip_id")
    private Trip trip;

    @Column(nullable = false)
    private int dayNumber;

    /** 그날 밤 묵는 숙소의 placeId. 다음 날 아침 출발점이 된다. 비어 있으면 정하지 않은 것. */
    @Column(length = 255)
    private String lodgingPlaceId;

    @OneToMany(mappedBy = "day", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("orderIndex ASC")
    private List<TripStop> stops = new ArrayList<>();

    public TripDay(Trip trip, int dayNumber) {
        this.trip = trip;
        this.dayNumber = dayNumber;
    }

    /** 그날 밤 숙소를 바꾼다. null 이면 비운다. */
    public void updateLodging(String lodgingPlaceId) {
        this.lodgingPlaceId = lodgingPlaceId;
    }

    /** 현재 마지막 순서 뒤에 장소를 추가한다. */
    public void addStop(String placeId) {
        this.stops.add(new TripStop(this, this.stops.size(), placeId));
    }
}