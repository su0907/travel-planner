package com.travelplanner.server.schedule;

import java.time.DayOfWeek;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * 한 장소의 주간 영업시간. 외부 호출 없이 동작하는 순수 계산이다.
 *
 * <p>시각은 일요일 00:00 을 0분으로 하는 "주 기준 분"(0 ~ 10079)으로 다룬다.
 * 자정을 넘기는 영업(예: 금 18:00 ~ 토 02:00)과 토요일 밤에서 일요일로 이어지는 영업도
 * 하나의 구간으로 표현한다.
 */
final class OpeningHours {

    static final int MINUTES_PER_DAY = 24 * 60;
    static final int MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

    /** 이어진 영업 구간을 따라갈 최대 횟수. 이어 붙은 구간(9~12시, 12~18시)이 많아도 무한 반복하지 않게 한다. */
    private static final int MAX_CHAIN = 16;

    /** 구글 영업시간의 한 시점. day 는 0=일요일 ~ 6=토요일. */
    record Moment(int day, int hour, int minute) {
    }

    /** 구글 영업시간의 한 구간. close 가 없으면 24시간 영업. */
    record Period(Moment open, Moment close) {
    }

    /** [start, end) 주 기준 분. end 가 MINUTES_PER_WEEK 를 넘으면 토요일 자정을 지나 일요일로 이어지는 구간이다. */
    record Interval(int start, int end) {
    }

    enum Status {
        /** 도착 시각에 영업 중이고, 머무는 동안 닫지 않는다. */
        OPEN,
        /** 도착 시각에는 영업 중이지만 머무는 중에 문을 닫는다. */
        CLOSES_DURING_VISIT,
        /** 도착 시각에 영업하지 않는다. */
        CLOSED
    }

    /**
     * @param minutesUntilClose 도착 시각부터 연속으로 영업하는 시간(분). 24시간 영업이면 null.
     */
    record Check(Status status, Integer minutesUntilClose) {
    }

    private final boolean alwaysOpen;
    private final List<Interval> intervals;

    private OpeningHours(boolean alwaysOpen, List<Interval> intervals) {
        this.alwaysOpen = alwaysOpen;
        this.intervals = intervals.stream().sorted(Comparator.comparingInt(Interval::start)).toList();
    }

    static OpeningHours alwaysOpen() {
        return new OpeningHours(true, List.of());
    }

    static OpeningHours of(List<Interval> intervals) {
        return new OpeningHours(false, intervals);
    }

    /**
     * 구글 Places 의 regularOpeningHours.periods 를 영업시간으로 바꾼다.
     *
     * @return 쓸 수 있는 구간이 하나도 없으면 null (영업시간 정보 없음)
     */
    static OpeningHours fromPeriods(List<Period> periods) {
        if (periods == null) {
            return null;
        }
        List<Interval> intervals = new ArrayList<>();
        for (Period period : periods) {
            if (period == null || !isValid(period.open())) {
                continue;
            }
            if (period.close() == null) {
                // 24시간 영업: 일요일 00:00 에 열고 닫는 시각이 없는 구간으로 온다.
                if (period.open().day() == 0 && period.open().hour() == 0 && period.open().minute() == 0) {
                    return alwaysOpen();
                }
                continue;
            }
            if (!isValid(period.close())) {
                continue;
            }
            intervals.add(interval(period.open(), period.close()));
        }
        return intervals.isEmpty() ? null : of(intervals);
    }

    private static boolean isValid(Moment moment) {
        return moment != null
                && moment.day() >= 0 && moment.day() <= 6
                && moment.hour() >= 0 && moment.hour() <= 23
                && moment.minute() >= 0 && moment.minute() <= 59;
    }

    private static Interval interval(Moment open, Moment close) {
        int start = weekMinute(open);
        int end = weekMinute(close);
        if (end <= start) {
            end += MINUTES_PER_WEEK; // 일요일로 넘어가는 구간
        }
        return new Interval(start, end);
    }

    private static int weekMinute(Moment moment) {
        return moment.day() * MINUTES_PER_DAY + moment.hour() * 60 + moment.minute();
    }

    /** 요일과 시각을 주 기준 분으로 바꾼다. 일요일 00:00 이 0. */
    static int weekMinute(DayOfWeek day, int hour, int minute) {
        return (day.getValue() % 7) * MINUTES_PER_DAY + hour * 60 + minute;
    }

    /**
     * 도착 시각에 영업 중인지, 머무는 동안 문을 닫지는 않는지 확인한다.
     *
     * @param arrivalMinute 도착 시각(주 기준 분)
     * @param dwellMinutes  머무는 시간(분)
     */
    Check check(int arrivalMinute, int dwellMinutes) {
        if (alwaysOpen) {
            return new Check(Status.OPEN, null);
        }
        if (minutesOpenFrom(arrivalMinute) <= 0) {
            return new Check(Status.CLOSED, 0);
        }

        int covered = 0;
        int time = arrivalMinute;
        for (int i = 0; i < MAX_CHAIN && covered < dwellMinutes; i++) {
            int open = minutesOpenFrom(time);
            if (open <= 0) {
                break;
            }
            covered += open;
            time += open;
        }
        return covered >= dwellMinutes
                ? new Check(Status.OPEN, covered)
                : new Check(Status.CLOSES_DURING_VISIT, covered);
    }

    /** 그 시각부터 이어서 영업하는 시간(분). 영업 중이 아니면 0. */
    private int minutesOpenFrom(int time) {
        int minute = Math.floorMod(time, MINUTES_PER_WEEK);
        int shifted = minute + MINUTES_PER_WEEK;
        int best = 0;
        for (Interval interval : intervals) {
            if (interval.start() <= minute && minute < interval.end()) {
                best = Math.max(best, interval.end() - minute);
            }
            if (interval.start() <= shifted && shifted < interval.end()) {
                best = Math.max(best, interval.end() - shifted);
            }
        }
        return best;
    }

    /** 그 요일에 문을 여는 시간을 사람이 읽는 문자열로. 예: "09:00~18:00", "휴무", "24시간 영업". */
    String describe(DayOfWeek day) {
        if (alwaysOpen) {
            return "24시간 영업";
        }
        int dayStart = (day.getValue() % 7) * MINUTES_PER_DAY;
        int dayEnd = dayStart + MINUTES_PER_DAY;

        List<String> parts = new ArrayList<>();
        for (Interval interval : intervals) {
            if (interval.start() < dayStart || interval.start() >= dayEnd) {
                continue;
            }
            String close;
            if (interval.end() == dayEnd) {
                close = "24:00";
            } else {
                close = clock(interval.end() % MINUTES_PER_DAY) + (interval.end() > dayEnd ? "(다음날)" : "");
            }
            parts.add(clock(interval.start() % MINUTES_PER_DAY) + "~" + close);
        }
        return parts.isEmpty() ? "휴무" : String.join(", ", parts);
    }

    /** 월요일부터 일요일까지 요일별 영업시간. 예: ["월 09:00~18:00", ..., "일 휴무"] */
    List<String> describeWeek() {
        List<String> week = new ArrayList<>();
        for (DayOfWeek day : DayOfWeek.values()) {
            week.add(day.getDisplayName(TextStyle.SHORT, Locale.KOREAN) + " " + describe(day));
        }
        return week;
    }

    private static String clock(int minuteOfDay) {
        return String.format(Locale.ROOT, "%02d:%02d", minuteOfDay / 60, minuteOfDay % 60);
    }
}