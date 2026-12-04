package com.travelplanner.server.trip;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.LinkedHashSet;
import java.util.Set;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "trip", indexes = @Index(name = "idx_trip_user", columnList = "user_id"))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Trip {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 이 여행을 만든 사용자(app_user.id). 다른 사용자의 여행은 읽거나 고칠 수 없다. */
    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(nullable = false, length = 100)
    private String title;

    /** 사용자가 입력한 목적지 이름(예: 오키나와). 구글에서 가져온 값이 아니다. */
    @Column(length = 100)
    private String destination;

    /** 여행 시작 날짜(목적지 현지 기준). 1일차의 날짜가 된다. */
    private LocalDate startDate;

    /** 주 이동 수단. DRIVE, WALK, TRANSIT 중 하나. 비어 있으면 DRIVE로 본다. */
    @Column(length = 20)
    private String travelMode;

    /**
     * 숙소의 placeId. 일차 분배의 기준점으로 쓴다.
     * 좌표는 구글 약관상 장기 저장이 안 되므로 placeId만 저장하고 조회 시 가져온다.
     */
    @Column(length = 255)
    private String lodgingPlaceId;

    /**
     * 공항의 placeId. 1일차 출발점과 마지막 날 도착점으로 쓴다(도착·출발 시각이 있을 때).
     * 좌표는 저장하지 않고 placeId만 저장한다.
     */
    @Column(length = 255)
    private String airportPlaceId;

    /**
     * 마지막 날 출발하는 공항의 placeId. 비어 있으면 도착 공항(airportPlaceId)과 같은 공항으로 본다.
     * 들어오는 공항과 나가는 공항이 다른 여행을 위한 값이다.
     */
    @Column(length = 255)
    private String departureAirportPlaceId;

    /** 목적지의 IANA 시간대(예: Asia/Tokyo). 영업시간·도착 시각 계산에 쓴다. */
    @Column(length = 64)
    private String timeZone;

    /**
     * 1일차에 공항에 도착하는 시각(목적지 현지). 비어 있으면 1일차도 다른 날처럼 시작한다.
     * 여행 종료 날짜는 저장하지 않는다. 시작 날짜와 일차 수로 계산한다.
     */
    private LocalTime arrivalTime;

    /** 마지막 날 공항에서 출발하는 시각(목적지 현지). 비어 있으면 마지막 날도 제한이 없다. */
    private LocalTime departureTime;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(nullable = false)
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "trip", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("dayNumber ASC")
    private Set<TripDay> days = new LinkedHashSet<>();

    public Trip(String title, Long userId) {
        this.title = title;
        this.userId = userId;
    }

    @PrePersist
    void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** 제목을 바꾸고 수정 시각을 갱신한다(하위 일차/장소만 바뀐 경우에도 호출). */
    public void update(String title) {
        this.title = title;
        this.updatedAt = LocalDateTime.now();
    }

    /** 여행 기본 정보를 통째로 바꾼다. 값이 null 이면 해당 정보를 비운다. */
    public void updateTripInfo(String destination, LocalDate startDate, String travelMode,
                               String lodgingPlaceId, String timeZone,
                               LocalTime arrivalTime, LocalTime departureTime) {
        this.destination = destination;
        this.startDate = startDate;
        this.travelMode = travelMode;
        this.lodgingPlaceId = lodgingPlaceId;
        this.timeZone = timeZone;
        this.arrivalTime = arrivalTime;
        this.departureTime = departureTime;
    }

    /** 도착 공항과 출발 공항을 바꾼다. null 이면 비운다(출발 공항이 null 이면 도착 공항과 같다). */
    public void updateAirport(String airportPlaceId, String departureAirportPlaceId) {
        this.airportPlaceId = airportPlaceId;
        this.departureAirportPlaceId = departureAirportPlaceId;
    }

    public void addDay(TripDay day) {
        this.days.add(day);
    }

    public void clearDays() {
        this.days.clear();
    }
}
