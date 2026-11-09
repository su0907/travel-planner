package com.travelplanner.server.schedule;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * 하루 일정의 도착·출발 시각을 계산한다. 외부 호출 없이 동작하는 순수 계산이다.
 *
 * <p>첫 장소에는 하루 시작 시각에 도착하고, 이후 장소는
 * "앞 장소 출발 시각 + 이동 시간"에 도착한다. 도착 시각은 분 단위로 올림한다
 * (화면에 보이는 시각보다 일찍 도착한 것으로 계산하지 않기 위해서다).
 */
final class ScheduleCalculator {

    private ScheduleCalculator() {
    }

    /** 한 장소 방문. 시각은 모두 목적지 현지 시각이다. */
    record Visit(LocalDateTime arrival, LocalDateTime departure) {
    }

    /**
     * @param dayStart       하루 시작 시각(첫 장소 도착 시각)
     * @param dwellMinutes   장소별 머무는 시간(분)
     * @param legSeconds     장소 사이 이동 시간(초). 크기는 장소 수 - 1 (장소가 없으면 0)
     */
    static List<Visit> compute(LocalDateTime dayStart, List<Integer> dwellMinutes, List<Long> legSeconds) {
        int count = dwellMinutes.size();
        int expectedLegs = Math.max(0, count - 1);
        if (legSeconds.size() != expectedLegs) {
            throw new IllegalArgumentException(
                    "이동 구간 수(" + legSeconds.size() + ")가 장소 수(" + count + ")와 맞지 않습니다.");
        }

        List<Visit> visits = new ArrayList<>();
        LocalDateTime arrival = dayStart;
        for (int i = 0; i < count; i++) {
            if (i > 0) {
                arrival = roundUpToMinute(visits.get(i - 1).departure().plusSeconds(legSeconds.get(i - 1)));
            }
            LocalDateTime departure = arrival.plusMinutes(dwellMinutes.get(i));
            visits.add(new Visit(arrival, departure));
        }
        return visits;
    }

    private static LocalDateTime roundUpToMinute(LocalDateTime time) {
        LocalDateTime truncated = time.truncatedTo(ChronoUnit.MINUTES);
        return truncated.equals(time) ? time : truncated.plusMinutes(1);
    }
}