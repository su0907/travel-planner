package com.travelplanner.server.trip;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TripRepository extends JpaRepository<Trip, Long> {

    /** 일차와 장소까지 한 번에 읽어 온다(트랜잭션 밖에서도 접근 가능). 내 여행만 찾는다. */
    @EntityGraph(attributePaths = {"days", "days.stops"})
    Optional<Trip> findWithDaysByIdAndUserId(Long id, Long userId);

    Optional<Trip> findByIdAndUserId(Long id, Long userId);

    /** 내 여행 목록(최근 수정한 순서). */
    @Query("""
            select new com.travelplanner.server.trip.TripSummary(
                t.id, t.title, t.updatedAt,
                (select count(d) from TripDay d where d.trip = t and d.dayNumber > 0),
                (select count(s) from TripStop s where s.day.trip = t))
            from Trip t
            where t.userId = :userId
            order by t.updatedAt desc
            """)
    List<TripSummary> findSummaries(@Param("userId") Long userId);
}

