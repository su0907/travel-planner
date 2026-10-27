package com.travelplanner.server.trip;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface TripRepository extends JpaRepository<Trip, Long> {

    /** 일차와 장소까지 한 번에 읽어 온다(트랜잭션 밖에서도 접근 가능). */
    @EntityGraph(attributePaths = {"days", "days.stops"})
    Optional<Trip> findWithDaysById(Long id);

    @Query("""
            select new com.travelplanner.server.trip.TripSummary(
                t.id, t.title, t.updatedAt,
                (select count(d) from TripDay d where d.trip = t),
                (select count(s) from TripStop s where s.day.trip = t))
            from Trip t
            order by t.updatedAt desc
            """)
    List<TripSummary> findSummaries();
}