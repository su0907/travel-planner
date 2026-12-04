import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useTrip } from '@/hooks/trip-context';
import { validateSchedule, type Place, type ScheduleResult } from '@/lib/api';
import type { Days } from '@/lib/days';
import { dayAnchors, type DayAnchor } from '@/lib/lodging';
import { STALE_COLOR, STATUS_COLORS, weekdayIndexOf, type StopView } from '@/lib/schedule';

/** 장소별 체류 시간을 따로 정하지 않은 장소에 쓰는 기본값(분). */
export const DEFAULT_DWELL_MINUTES = 60;

/** 한 번 확인한 뒤 일정·설정이 바뀌면, 이만큼(ms) 가만히 있을 때 자동으로 다시 확인한다. */
const AUTO_CHECK_DELAY_MS = 2500;

/** 확인에 쓴 여행 설정. 공항 도착·출발 시각이 없으면 null. */
export type ScheduleSettings = {
  startDate: string;
  dayStartTime: string;
  arrivalTime: string | null;
  departureTime: string | null;
  arrivalBufferMinutes: number;
  departureBufferMinutes: number;
  /** 도착 공항의 placeId. 정하지 않았으면 null. */
  airportPlaceId: string | null;
  /** 출발 공항의 placeId. 도착 공항과 같으면 도착 공항과 같은 값이다. 정하지 않았으면 null. */
  departureAirportPlaceId: string | null;
};

/**
 * check() 에 직접 넘기는 설정. 공항 시각·여유 시간을 생략하면 지금 여행의 값을 쓴다.
 * (설정 창에서 방금 바꾼 값은 아직 화면에 반영되기 전일 수 있으니, 바꾼 값을 쓰려면 함께 넘긴다.)
 */
export type ScheduleOverride = {
  startDate: string;
  dayStartTime: string;
  arrivalTime?: string | null;
  departureTime?: string | null;
  arrivalBufferMinutes?: number;
  departureBufferMinutes?: number;
  airport?: Place | null;
  /** 출발 공항(null 이면 도착 공항과 같다). 생략하면 지금 여행의 값을 쓴다. */
  departureAirport?: Place | null;
};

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

function makeKey(days: Days, settings: ScheduleSettings, anchors: DayAnchor[]): string {
  const body = days
    .map((day) => day.map((p) => `${p.placeId}:${p.dwellMinutes ?? ''}`).join(','))
    .join('/');
  return [
    settings.startDate,
    settings.dayStartTime,
    settings.arrivalTime ?? '',
    settings.departureTime ?? '',
    settings.arrivalBufferMinutes,
    settings.departureBufferMinutes,
    anchors.map((a) => `${a.startPlaceId ?? ''}>${a.endPlaceId ?? ''}`).join(','),
    body,
  ].join('|');
}

/** lodgingKey("id1,,id3")를 placeId 목록(없으면 null)으로 되돌린다. */
function lodgingIdsOf(lodgingKey: string): (string | null)[] {
  return lodgingKey === '' ? [] : lodgingKey.split(',').map((id) => (id === '' ? null : id));
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/**
 * 일정의 도착 시각과 장소별 영업 여부를 서버에서 확인한다.
 * - check(): 지금의 여행 설정(시작 날짜·하루 시작 시각·공항 도착/출발 시각)으로 확인한다. 설정을 직접 넘길 수도 있다.
 * - 공항 도착·출발 시각은 여행 상태(TripProvider)에서 직접 읽는다.
 * - 1일차는 공항 도착 시각 뒤부터, 마지막 날은 공항 출발 시각 전까지의 일정만 허용한다(여유 시간은 서버가 정한다).
 * - 일정이나 설정이 바뀌면 결과를 지우지 않고 stale(이전 결과)로 표시한다.
 * - 구글 영업시간 조회는 요금이 드는 호출이라 처음 한 번은 버튼을 눌렀을 때만 한다.
 *   한 번 확인한 뒤에는 일정·설정이 바뀌고 잠시 가만히 있으면 자동으로 다시 확인한다.
 *   (확인에 실패했으면 같은 일정으로는 자동으로 다시 시도하지 않는다.)
 */
export function useScheduleCheck(days: Days, startDate: string | null, dayStartTime: string) {
  const {
    arrivalTime,
    departureTime,
    arrivalBufferMinutes,
    departureBufferMinutes,
    airport,
    departureAirport,
    lodgings,
  } = useTrip();
  const airportPlaceId = airport?.placeId ?? null;
  const departureAirportPlaceId = (departureAirport ?? airport)?.placeId ?? null;
  // 숙소가 바뀌면 키가 달라지도록 placeId 문자열로 바꿔 둔다(목록 참조는 렌더마다 같을 필요가 없다).
  const lodgingKey = lodgings.map((p) => p?.placeId ?? '').join(',');
  const requestId = useRef(0);

  const [checked, setChecked] = useState<Checked | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPlaces = useMemo(() => days.reduce((sum, day) => sum + day.length, 0), [days]);

  const check = useCallback(
    async (override?: ScheduleOverride) => {
      const settings: ScheduleSettings | null = override
        ? {
            startDate: override.startDate,
            dayStartTime: override.dayStartTime,
            arrivalTime: override.arrivalTime === undefined ? arrivalTime : override.arrivalTime,
            departureTime:
              override.departureTime === undefined ? departureTime : override.departureTime,
            arrivalBufferMinutes: override.arrivalBufferMinutes ?? arrivalBufferMinutes,
            departureBufferMinutes: override.departureBufferMinutes ?? departureBufferMinutes,
            airportPlaceId:
              override.airport === undefined ? airportPlaceId : (override.airport?.placeId ?? null),
            departureAirportPlaceId:
              override.airport === undefined && override.departureAirport === undefined
                ? departureAirportPlaceId
                : ((override.departureAirport ?? override.airport)?.placeId ?? null),
          }
        : startDate !== null
          ? {
              startDate,
              dayStartTime,
              arrivalTime,
              departureTime,
              arrivalBufferMinutes,
              departureBufferMinutes,
              airportPlaceId,
              departureAirportPlaceId,
            }
          : null;
      if (settings === null || totalPlaces === 0) return;

      // 일차마다 출발지(공항·전날 숙소)와 마지막 도착지(공항)를 정해 서버에 알린다.
      const anchors = dayAnchors(
        days.length,
        lodgingIdsOf(lodgingKey),
        settings.airportPlaceId,
        settings.departureAirportPlaceId,
        settings.arrivalTime,
        settings.departureTime,
      );

      const id = ++requestId.current;
      const key = makeKey(days, settings, anchors);

      setChecking(true);
      setError(null);
      try {
        const result = await validateSchedule({
          startDate: settings.startDate,
          dayStartTime: settings.dayStartTime,
          arrivalTime: settings.arrivalTime,
          departureTime: settings.departureTime,
          arrivalBufferMinutes: settings.arrivalBufferMinutes,
          departureBufferMinutes: settings.departureBufferMinutes,
          defaultDwellMinutes: DEFAULT_DWELL_MINUTES,
          days: days.map((day, index) => ({
            dayNumber: index + 1,
            stops: day.map((p) => ({ placeId: p.placeId, dwellMinutes: p.dwellMinutes })),
            startPlaceId: anchors[index].startPlaceId,
            endPlaceId: anchors[index].endPlaceId,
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
    [
      days,
      startDate,
      dayStartTime,
      arrivalTime,
      departureTime,
      arrivalBufferMinutes,
      departureBufferMinutes,
      airportPlaceId,
      departureAirportPlaceId,
      lodgingKey,
      totalPlaces,
    ],
  );

  /** 지금 일정·설정의 키. 한 번도 확인하지 않았고 시작 날짜도 없으면 null. */
  const currentKey = useMemo(() => {
    const nowSettings: ScheduleSettings | null =
      startDate !== null
        ? {
            startDate,
            dayStartTime,
            arrivalTime,
            departureTime,
            arrivalBufferMinutes,
            departureBufferMinutes,
            airportPlaceId,
            departureAirportPlaceId,
          }
        : (checked?.settings ?? null);
    if (nowSettings === null) return null;
    const anchors = dayAnchors(
      days.length,
      lodgingIdsOf(lodgingKey),
      nowSettings.airportPlaceId,
      nowSettings.departureAirportPlaceId,
      nowSettings.arrivalTime,
      nowSettings.departureTime,
    );
    return makeKey(days, nowSettings, anchors);
  }, [
    checked,
    days,
    startDate,
    dayStartTime,
    arrivalTime,
    departureTime,
    arrivalBufferMinutes,
    departureBufferMinutes,
    airportPlaceId,
    departureAirportPlaceId,
    lodgingKey,
  ]);

  /** 지금 일정·설정과 확인했을 때가 달라졌는지 */
  const stale = checked !== null && currentKey !== null && checked.key !== currentKey;

  // 한 번 확인한 뒤 일정·설정이 바뀌면, 잠시 가만히 있을 때 자동으로 다시 확인한다.
  const checkRef = useRef(check);
  checkRef.current = check;
  const autoTriedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!stale || currentKey === null || startDate === null || totalPlaces === 0) return;
    // 같은 일정으로 이미 자동 확인을 시도했다면(실패 포함) 다시 하지 않는다.
    if (autoTriedKey.current === currentKey) return;

    const timer = setTimeout(() => {
      autoTriedKey.current = currentKey;
      void checkRef.current();
    }, AUTO_CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [stale, currentKey, startDate, totalPlaces]);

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
    const { closesDuringVisit, closed, unknown, overWindow } = checked.result.summary;
    const problems = closesDuringVisit + closed + overWindow;

    let headline: string;
    let color: string;
    if (problems === 0) {
      headline = `모든 장소가 영업 중이에요${unknown > 0 ? ` (정보 없음 ${unknown}곳)` : ''}`;
      color = STATUS_COLORS.OPEN;
    } else {
      const parts: string[] = [];
      if (closed > 0) parts.push(`영업 안 함 ${closed}곳`);
      if (closesDuringVisit > 0) parts.push(`머무는 중 마감 ${closesDuringVisit}곳`);
      if (overWindow > 0) parts.push(`출발 일정 초과 ${overWindow}곳`);
      if (unknown > 0) parts.push(`정보 없음 ${unknown}곳`);
      headline = `${problems}곳 확인이 필요해요 · ${parts.join(' · ')}`;
      color = STATUS_COLORS.CLOSED;
    }

    const {
      startDate: checkedDate,
      dayStartTime: checkedTime,
      arrivalTime: checkedArrival,
      departureTime: checkedDeparture,
    } = checked.settings;
    const firstDay = checked.result.days[0];
    const lastDay = checked.result.days[checked.result.days.length - 1];

    // 어떤 시각을 기준으로 계산했는지 한 줄로 알려 준다.
    const timing: string[] = [`${checkedDate} 시작`, `매일 ${checkedTime} 출발`];
    if (checkedArrival !== null && firstDay) {
      const travel =
        firstDay.startTravelMinutes != null
          ? ` (공항에서 첫 장소까지 이동 ${firstDay.startTravelMinutes}분 포함)`
          : '';
      timing.push(`1일차는 도착 ${checkedArrival} 뒤인 ${firstDay.windowStart}부터${travel}`);
    }
    if (checked.result.days.some((d, i) => i > 0 && d.startTravelMinutes != null)) {
      timing.push('숙소를 정한 날은 숙소에서 첫 장소까지 이동 시간 포함');
    }
    if (checkedDeparture !== null && lastDay?.windowEnd) {
      const travel =
        lastDay.endTravelMinutes != null
          ? ` (공항까지 이동 ${lastDay.endTravelMinutes}분 포함)`
          : '';
      timing.push(`마지막 날은 출발 ${checkedDeparture} 전인 ${lastDay.windowEnd}까지${travel}`);
    }
    const base = `${timing.join(' · ')} · 머무는 시간은 장소별로 정한 값이고, 정하지 않은 곳은 ${DEFAULT_DWELL_MINUTES}분 기준이에요. 정기 영업시간만 반영하고, 공휴일·임시 휴무는 반영하지 않아요. 장소를 누르면 요일별 영업시간을 볼 수 있어요.`;

    if (stale) {
      return {
        headline,
        color: STALE_COLOR,
        note: `일정이나 설정이 바뀌어 이전 결과예요. 잠시 뒤 자동으로 다시 확인해요. (안 되면 "영업시간 확인"을 눌러 주세요)\n${base}`,
      };
    }
    return { headline, color, note: base };
  }, [checked, stale]);

  return { checking, error, summary, stale, stopOf, check };
}

export type HoursCheck = ReturnType<typeof useScheduleCheck>;
