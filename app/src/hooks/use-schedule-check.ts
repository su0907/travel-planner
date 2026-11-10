import { useCallback, useMemo, useRef, useState } from 'react';

import { validateSchedule, type ScheduleResult } from '@/lib/api';
import type { Days } from '@/lib/days';
import { STALE_COLOR, STATUS_COLORS, weekdayIndexOf, type StopView } from '@/lib/schedule';

/** 장소별 체류 시간을 따로 정하지 않았으므로 모든 장소에 같은 값을 쓴다(분). */
export const DEFAULT_DWELL_MINUTES = 60;

export type ScheduleSettings = { startDate: string; dayStartTime: string };

type Checked = {
  /** 확인했을 때의 일정·설정. 지금과 다르면 "이전 결과"로 본다. */
  key: string;
  settings: ScheduleSettings;
  result: ScheduleResult;
};

export type HoursSummary = {
  headline: string;
  color: string;
  /** 어떤 설정으로 계산했는지, 이전 결과인지, 한계 안내 */
  note: string;
};

function makeKey(days: Days, settings: ScheduleSettings): string {
  const body = days.map((day) => day.map((p) => p.placeId).join(',')).join('/');
  return `${settings.startDate}|${settings.dayStartTime}|${body}`;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/**
 * 일정의 도착 시각과 장소별 영업 여부를 서버에서 확인한다.
 * - check(): 지금의 여행 설정(시작 날짜·하루 시작 시각)으로 확인한다. 설정을 직접 넘길 수도 있다.
 * - 일정이나 설정이 바뀌면 결과를 지우지 않고 stale(이전 결과)로 표시한다.
 * - 구글 영업시간 조회는 요금이 드는 호출이라 버튼을 눌렀을 때만 한다.
 */
export function useScheduleCheck(days: Days, startDate: string | null, dayStartTime: string) {
  const requestId = useRef(0);

  const [checked, setChecked] = useState<Checked | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPlaces = useMemo(() => days.reduce((sum, day) => sum + day.length, 0), [days]);

  const check = useCallback(
    async (override?: ScheduleSettings) => {
      const settings = override ?? (startDate !== null ? { startDate, dayStartTime } : null);
      if (settings === null || totalPlaces === 0) return;

      const id = ++requestId.current;
      const key = makeKey(days, settings);

      setChecking(true);
      setError(null);
      try {
        const result = await validateSchedule({
          startDate: settings.startDate,
          dayStartTime: settings.dayStartTime,
          defaultDwellMinutes: DEFAULT_DWELL_MINUTES,
          days: days.map((day, index) => ({
            dayNumber: index + 1,
            stops: day.map((p) => ({ placeId: p.placeId })),
          })),
        });
        if (id !== requestId.current) return;
        setChecked({ key, settings, result });
      } catch (e) {
        if (id !== requestId.current) return;
        setError(errorMessage(e));
      } finally {
        if (id === requestId.current) setChecking(false);
      }
    },
    [days, startDate, dayStartTime, totalPlaces],
  );

  /** 지금 일정·설정과 확인했을 때가 달라졌는지 */
  const stale = useMemo(() => {
    if (checked === null) return false;
    const nowSettings =
      startDate !== null ? { startDate, dayStartTime } : checked.settings;
    return checked.key !== makeKey(days, nowSettings);
  }, [checked, days, startDate, dayStartTime]);

  const stops = useMemo(() => {
    const map = new Map<string, StopView>();
    if (checked === null) return map;
    for (const day of checked.result.days) {
      for (const stop of day.stops) {
        map.set(stop.placeId, {
          ...stop,
          nextDay: stop.date !== day.date,
          weekdayIndex: weekdayIndexOf(stop.date),
        });
      }
    }
    return map;
  }, [checked]);

  /** 장소의 영업 확인 결과. 일정에서 빠진 장소나 아직 확인하지 않은 장소는 undefined. */
  const stopOf = useCallback((placeId: string) => stops.get(placeId), [stops]);

  const summary = useMemo<HoursSummary | null>(() => {
    if (checked === null) return null;
    const { closesDuringVisit, closed, unknown } = checked.result.summary;
    const problems = closesDuringVisit + closed;

    let headline: string;
    let color: string;
    if (problems === 0) {
      headline = `모든 장소가 영업 중이에요${unknown > 0 ? ` (정보 없음 ${unknown}곳)` : ''}`;
      color = STATUS_COLORS.OPEN;
    } else {
      const parts: string[] = [];
      if (closed > 0) parts.push(`영업 안 함 ${closed}곳`);
      if (closesDuringVisit > 0) parts.push(`머무는 중 마감 ${closesDuringVisit}곳`);
      if (unknown > 0) parts.push(`정보 없음 ${unknown}곳`);
      headline = `${problems}곳 확인이 필요해요 · ${parts.join(' · ')}`;
      color = STATUS_COLORS.CLOSED;
    }

    const { startDate: checkedDate, dayStartTime: checkedTime } = checked.settings;
    const base = `${checkedDate} 시작 · 매일 ${checkedTime} 출발 · 장소당 ${DEFAULT_DWELL_MINUTES}분 기준이에요. 정기 영업시간만 반영하고, 공휴일·임시 휴무는 반영하지 않아요. 장소를 누르면 요일별 영업시간을 볼 수 있어요.`;

    if (stale) {
      return {
        headline,
        color: STALE_COLOR,
        note: `일정이나 설정이 바뀌어 이전 결과예요. "영업시간 확인"을 다시 눌러 주세요.\n${base}`,
      };
    }
    return { headline, color, note: base };
  }, [checked, stale]);

  return { checking, error, summary, stale, stopOf, check };
}

export type HoursCheck = ReturnType<typeof useScheduleCheck>;