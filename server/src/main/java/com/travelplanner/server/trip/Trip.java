package com.travelplanner.server.trip;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashSet;
import java.util.Set;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "trip")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Trip {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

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

    /** 목적지의 IANA 시간대(예: Asia/Tokyo). 영업시간·도착 시각 계산에 쓴다. */
    @Column(length = 64)
    private String timeZone;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(nullable = false)
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "trip", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("dayNumber ASC")
    private Set<TripDay> days = new LinkedHashSet<>();

    public Trip(String title) {
        this.title = title;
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
                               String lodgingPlaceId, String timeZone) {
        this.destination = destination;
        this.startDate = startDate;
        this.travelMode = travelMode;
        this.lodgingPlaceId = lodgingPlaceId;
        this.timeZone = timeZone;
    }

    public void addDay(TripDay day) {
        this.days.add(day);
    }

    public void clearDays() {
        this.days.clear();
    }
}