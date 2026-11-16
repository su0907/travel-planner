import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  fetchDayLegs,
  fetchRoute,
  splitPlaces,
  type DayLegs,
  type Place,
  type TripInfo,
} from '@/lib/api';
import {
  addEmptyDay,
  addPlaceToDay,
  clampDay,
  containsPlace,
  MAX_DAYS,
  movePlaceInDay,
  movePlaceToDay,
  removeDayAt,
  removePlaceFromDay,
  replaceDay,
  resizeDays,
  routeKey,
  setPlaceDwell,
  totalPlaceCount,
  type Days,
} from '@/lib/days';
import { fitLodgings, removeLodgingAt, setLodgingFrom, type Lodgings } from '@/lib/lodging';
import { buildOverview, overviewKey, worstMode, type OverviewData } from '@/lib/overview';
import { daysBetween } from '@/lib/schedule';
import {
  buildStops,
  MIN_PLACES_FOR_OPTIMIZE,
  type RouteData,
} from '@/lib/route';

/** 계산해 둔 경로를 몇 개까지 기억할지 */
const MAX_CACHED_ROUTES = 50;
/** 계산해 둔 전체 일정 경로를 몇 개까지 기억할지 */
const MAX_CACHED_OVERVIEWS = 20;
/** 하루 시작 시각의 기본값 */
export const DEFAULT_DAY_START_TIME = '09:00';
/** 공항 도착 후 첫 일정까지의 여유 시간(분) 기본값 */
export const DEFAULT_ARRIVAL_BUFFER_MINUTES = 120;
/** 마지막 일정이 끝나야 하는, 공항 출발 전 여유 시간(분) 기본값 */
export const DEFAULT_DEPARTURE_BUFFER_MINUTES = 180;

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/**
 * 일차별로 담은 장소 목록(days)과, 지금 보고 있는 일차의 경로를 관리한다.
 * - places 는 "지금 보고 있는 일차"의 장소 목록이다(순서 = 방문 순서).
 * - 일차를 바꾸거나 목록이 바뀌면 그 일차의 경로를 다시 계산한다(optimize=false).
 *   같은 순서로 이미 계산한 정상 경로는 다시 요청하지 않고 재사용한다.
 * - optimizeOrder()는 지금 일차의 경유지 순서를 서버가 최적화하게 한다.
 * - splitIntoDays()는 담은 장소 전체를 가까운 것끼리 묶어 일차를 새로 만든다.
 * - showOverview()는 모든 일차를 한 번에 보는 "전체 일정" 보기로 바꾼다. 경로는 일차별로 따로 구한다
 *   (일차 사이 이동은 계산하지 않고, 이미 계산해 둔 일차의 경로는 다시 요청하지 않고 재사용한다).
 *   전체 보기에서는 목록을 고칠 수 없고, 일차를 고르면 그 일차 보기로 돌아간다.
 * - 저장한 일정과 연결된 경우 tripId/tripTitle을 갖는다(덮어쓰기 저장에 사용).
 * - destination/startDate/arrivalTime/departureTime/공항(airport)은 여행 정보로, 일차별 숙소(lodgings)는 일차와 함께 저장한다.
 *   dayStartTime 과 공항 여유 시간(arrivalBufferMinutes/departureBufferMinutes)은 이번 실행에서만 기억하는 설정이다.
 * - 여행 종료 날짜는 따로 두지 않는다. 시작 날짜 + (일차 수 - 1) 이다.
 *   그래서 일차를 더하거나 지우면 종료 날짜도 따라간다.
 * - startNewTrip()은 새 여행을 시작한다(기간만큼 빈 일차를 만든다).
 * - applyTripSettings()는 달력에서 고른 기간으로 일차 수를 맞춘다(줄어들면 장소는 마지막 일차로 합친다).
 */
export function useItinerary() {
  const requestId = useRef(0);
  const skipFetch = useRef(false);
  const routeCache = useRef(new Map<string, RouteData>());

  const overviewRequestId = useRef(0);
  const overviewCache = useRef(new Map<string, OverviewData>());

  const [days, setDays] = useState<Days>([[]]);
  const [activeDayRaw, setActiveDay] = useState(0);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 전체 일정 보기
  const [overviewRequested, setOverviewRequested] = useState(false);
  const [overviewResult, setOverviewResult] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // 저장한 일정과의 연결
  const [tripId, setTripId] = useState<number | null>(null);
  const [tripTitle, setTripTitle] = useState<string | null>(null);

  // 여행 정보: 목적지·시작 날짜·공항 도착/출발 시각은 일정과 함께 저장한다. 하루 시작 시각과 공항 여유 시간은 이번 실행에서만 기억한다.
  const [destination, setDestination] = useState<string | null>(null);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [arrivalTime, setArrivalTime] = useState<string | null>(null);
  const [departureTime, setDepartureTime] = useState<string | null>(null);
  const [dayStartTime, setDayStartTime] = useState(DEFAULT_DAY_START_TIME);
  // 공항과 일차별 그날 밤 숙소(lodgings[i] = (i+1)일차 밤). 일정 시간 계산의 출발·도착 지점으로 쓴다.
  const [airport, setAirport] = useState<Place | null>(null);
  const [lodgingsRaw, setLodgingsRaw] = useState<Lodgings>([]);
  const [arrivalBufferMinutes, setArrivalBufferMinutes] = useState(DEFAULT_ARRIVAL_BUFFER_MINUTES);
  const [departureBufferMinutes, setDepartureBufferMinutes] = useState(
    DEFAULT_DEPARTURE_BUFFER_MINUTES,
  );

  const activeDay = clampDay(activeDayRaw, days);
  const places = days[activeDay];
  const totalPlaces = totalPlaceCount(days);

  // 일차 수가 바뀌면 숙소 목록도 그 길이에 맞춘다(일차를 지우는 경우는 removeDay 가 먼저 해당 일차를 뺀다).
  const lodgings = useMemo(() => fitLodgings(lodgingsRaw, days.length), [lodgingsRaw, days.length]);
  useEffect(() => {
    setLodgingsRaw((prev) => fitLodgings(prev, days.length));
  }, [days.length]);

  // 일차가 하나뿐이면 전체 보기가 의미 없으니 자동으로 끈다.
  const overview = overviewRequested && days.length > 1;
  const currentOverviewKey = useMemo(() => overviewKey(days), [days]);
  // 지금 일정과 구성이 같은 결과만 보여 준다(편집 직후의 오래된 결과를 숨긴다).
  const overviewData =
    overviewResult !== null && overviewResult.key === currentOverviewKey ? overviewResult : null;

  // ---------- 목록 조작 (지금 보고 있는 일차 기준) ----------
  /** 어느 일차에든 담겨 있는지(검색 결과의 "담음" 표시에 사용) */
  const hasPlace = useCallback(
    (placeId: string) => containsPlace(days, placeId),
    [days],
  );

  /** 지금 일차의 끝에 담는다. 전체 보기 중이면 그 일차 보기로 돌아간다. */
  const addPlace = useCallback(
    (place: Place) => {
      setOverviewRequested(false);
      setDays((prev) => addPlaceToDay(prev, activeDay, place));
    },
    [activeDay],
  );

  const removePlace = useCallback(
    (placeId: string) => setDays((prev) => removePlaceFromDay(prev, activeDay, placeId)),
    [activeDay],
  );

  const movePlace = useCallback(
    (index: number, direction: -1 | 1) =>
      setDays((prev) => movePlaceInDay(prev, activeDay, index, direction)),
    [activeDay],
  );

  /** 지금 일차의 장소를 다른 일차(0부터)의 맨 끝으로 옮긴다. */
  const moveToDay = useCallback(
    (placeId: string, toDay: number) =>
      setDays((prev) => movePlaceToDay(prev, activeDay, placeId, toDay)),
    [activeDay],
  );

  /** 장소의 체류 시간(분)을 바꾼다. null 이면 기본값으로 되돌린다. 경로는 다시 계산하지 않는다. */
  const setDwell = useCallback(
    (placeId: string, minutes: number | null) =>
      setDays((prev) => setPlaceDwell(prev, placeId, minutes)),
    [],
  );

  /**
   * dayIndex(0부터) 일차 밤의 숙소를 정한다. place 가 null 이면 비운다.
   * 뒤 일차가 비어 있거나 같은 숙소였다면 함께 바뀐다(다른 숙소가 나오면 거기서 멈춘다).
   */
  const setLodging = useCallback(
    (dayIndex: number, place: Place | null) =>
      setLodgingsRaw((prev) => setLodgingFrom(prev, dayIndex, place, days.length)),
    [days.length],
  );

  // ---------- 일차 조작 ----------
  /** 일차를 고른다. 전체 보기 중이었다면 그 일차 보기로 돌아간다. */
  const selectDay = useCallback((index: number) => {
    setActiveDay(index);
    setOverviewRequested(false);
  }, []);

  /** 모든 일차를 한 번에 보는 전체 일정 보기로 바꾼다. */
  const showOverview = useCallback(() => setOverviewRequested(true), []);

  const addDay = useCallback(() => {
    if (days.length >= MAX_DAYS) return;
    setDays((prev) => addEmptyDay(prev));
    setActiveDay(days.length);
    setOverviewRequested(false);
  }, [days.length]);

  /** 일차를 지운다(그 일차의 장소도 함께). 마지막 하나는 지울 수 없다. */
  const removeDay = useCallback((index: number) => {
    setDays((prev) => removeDayAt(prev, index));
    setLodgingsRaw((prev) => removeLodgingAt(prev, index));
    setActiveDay((prevActive) => (index < prevActive ? prevActive - 1 : prevActive));
  }, []);

  /** 전체 삭제. 모든 일차를 비우고 저장한 일정과의 연결도 끊는다(다음 저장은 새 일정). */
  const clearAll = useCallback(() => {
    setDays([[]]);
    setActiveDay(0);
    setOverviewRequested(false);
    setTripId(null);
    setTripTitle(null);
    setDestination(null);
    setStartDate(null);
    setArrivalTime(null);
    setDepartureTime(null);
    setArrivalBufferMinutes(DEFAULT_ARRIVAL_BUFFER_MINUTES);
    setDepartureBufferMinutes(DEFAULT_DEPARTURE_BUFFER_MINUTES);
    setAirport(null);
    setLodgingsRaw([]);
  }, []);

  // ---------- 저장 연결 ----------
  const markSaved = useCallback((id: number, title: string) => {
    setTripId(id);
    setTripTitle(title);
  }, []);

  /** 저장해 둔 일정을 불러와 일차 전체를 통째로 바꾼다. */
  const loadDays = useCallback(
    (
      next: Days,
      id: number,
      title: string,
      info: TripInfo,
      extra: { airport: Place | null; lodgings: Lodgings },
    ) => {
      setDays(next.length > 0 ? next : [[]]);
      setActiveDay(0);
      setOverviewRequested(false);
      setTripId(id);
      setTripTitle(title);
      setDestination(info.destination);
      setStartDate(info.startDate);
      setArrivalTime(info.arrivalTime);
      setDepartureTime(info.departureTime);
      setArrivalBufferMinutes(DEFAULT_ARRIVAL_BUFFER_MINUTES);
      setDepartureBufferMinutes(DEFAULT_DEPARTURE_BUFFER_MINUTES);
      setAirport(extra.airport);
      setLodgingsRaw(extra.lodgings);
    },
    [],
  );

  /**
   * 새 여행을 시작한다. 지금 일정을 모두 비우고, 고른 기간만큼 빈 일차를 만든다.
   * 저장한 일정과의 연결도 끊는다(다음 저장은 새 일정).
   */
  const startNewTrip = useCallback(
    (settings: {
      destination: string | null;
      startDate: string;
      endDate: string;
      arrivalTime: string | null;
      departureTime: string | null;
    }) => {
      const count = Math.max(
        1,
        Math.min(MAX_DAYS, daysBetween(settings.startDate, settings.endDate) + 1),
      );
      setDays(Array.from({ length: count }, () => [] as Place[]));
      setActiveDay(0);
      setOverviewRequested(false);
      setTripId(null);
      setTripTitle(null);
      setDestination(settings.destination);
      setStartDate(settings.startDate);
      setArrivalTime(settings.arrivalTime);
      setDepartureTime(settings.departureTime);
      setArrivalBufferMinutes(DEFAULT_ARRIVAL_BUFFER_MINUTES);
      setDepartureBufferMinutes(DEFAULT_DEPARTURE_BUFFER_MINUTES);
      setAirport(null);
      setLodgingsRaw([]);
    },
    [],
  );

  /**
   * 달력에서 고른 기간과 공항 시각을 적용한다. 일차 수를 기간에 맞춘다.
   * 돌려주는 값: 일차가 줄어서 마지막 일차로 합쳐진 장소 수.
   */
  const applyTripSettings = useCallback(
    (settings: {
      startDate: string;
      endDate: string;
      arrivalTime: string | null;
      departureTime: string | null;
      dayStartTime: string;
      arrivalBufferMinutes: number;
      departureBufferMinutes: number;
      airport: Place | null;
    }): number => {
      const count = Math.min(MAX_DAYS, daysBetween(settings.startDate, settings.endDate) + 1);
      const resized = resizeDays(days, count);
      if (resized.days !== days) setDays(resized.days);
      setStartDate(settings.startDate);
      setArrivalTime(settings.arrivalTime);
      setDepartureTime(settings.departureTime);
      setDayStartTime(settings.dayStartTime);
      setArrivalBufferMinutes(settings.arrivalBufferMinutes);
      setDepartureBufferMinutes(settings.departureBufferMinutes);
      setAirport(settings.airport);
      return resized.moved;
    },
    [days],
  );

  // ---------- 일차 나누기 ----------
  /** 담은 장소 전체를 dayCount 개의 일차로 나눈다. 지금의 일차 구성은 바뀐다. */
  const splitIntoDays = useCallback(
    async (dayCount: number) => {
      const all = days.flat();
      if (all.length < 2) return;

      setSplitting(true);
      setError(null);
      try {
        const groups = await splitPlaces(all, dayCount);
        const byId = new Map(all.map((p) => [p.placeId, p] as const));
        const next: Days = groups.map((ids) =>
          ids.map((id) => byId.get(id)).filter((p): p is Place => p !== undefined),
        );
        if (next.length === 0) {
          throw new Error('일차를 나누지 못했습니다.');
        }
        // 여행 기간을 정해 둔 경우 일차 수는 기간이 정한다. 모자라면 빈 일차로 채운다.
        while (startDate !== null && next.length < dayCount && next.length < MAX_DAYS) {
          next.push([]);
        }
        setDays(next);
        setActiveDay(0);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setSplitting(false);
      }
    },
    [days, startDate],
  );

  // ---------- 경로 계산 (지금 일차, 목록 순서 그대로) ----------
  /** 정상(자동차) 경로만 기억한다. 대체 경로가 캐시에 남아 계속 쓰이지 않게 하기 위해서다. */
  const rememberRoute = useCallback((key: string, data: RouteData) => {
    if ((data.result.mode ?? 'DRIVE') !== 'DRIVE') return;
    const cache = routeCache.current;
    if (cache.size >= MAX_CACHED_ROUTES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, data);
  }, []);

  useEffect(() => {
    if (skipFetch.current) {
      skipFetch.current = false;
      return;
    }

    const id = ++requestId.current;
    setError(null);

    if (places.length < 2) {
      setRouteData(null);
      setLoading(false);
      return;
    }

    const key = routeKey(places);
    const cached = routeCache.current.get(key);
    if (cached) {
      setRouteData(cached);
      setLoading(false);
      return;
    }

    setRouteData(null);
    setLoading(true);
    const snapshot = [...places];

    fetchRoute(snapshot, false)
      .then((result) => {
        if (id !== requestId.current) return;
        const data: RouteData = { result, stops: buildStops(snapshot, result) };
        rememberRoute(key, data);
        setRouteData(data);
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setError(errorMessage(e));
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [places, rememberRoute]);

  // ---------- 전체 일정 경로 (일차별로 따로) ----------
  const rememberOverview = useCallback((data: OverviewData) => {
    if (data.mode !== 'DRIVE') return;
    const cache = overviewCache.current;
    if (cache.size >= MAX_CACHED_OVERVIEWS) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(data.key, data);
  }, []);

  /**
   * 한 일차의 구간을 구한다. 그 일차를 보면서 이미 계산해 둔 경로가 있으면 요청하지 않고 쓴다.
   * 그래서 일차 하나만 고쳐도 바뀐 일차만 다시 계산한다.
   */
  const loadDayLegs = useCallback(
    async (day: Place[]): Promise<DayLegs> => {
      if (day.length < 2) return { legs: [], mode: 'DRIVE', result: null };

      const key = routeKey(day);
      const cached = routeCache.current.get(key);
      if (cached) {
        return { legs: cached.result.legs, mode: cached.result.mode ?? 'DRIVE', result: null };
      }

      const fetched = await fetchDayLegs(day);
      if (fetched.result) {
        rememberRoute(key, { result: fetched.result, stops: buildStops(day, fetched.result) });
      }
      return fetched;
    },
    [rememberRoute],
  );

  useEffect(() => {
    if (!overview) return;

    const id = ++overviewRequestId.current;
    setOverviewError(null);

    // 경로를 구할 일차(장소 2곳 이상)가 하나도 없으면 오류 없이 장소 목록만 보여 준다.
    if (!days.some((day) => day.length >= 2)) {
      setOverviewResult(null);
      setOverviewLoading(false);
      return;
    }

    const cached = overviewCache.current.get(currentOverviewKey);
    if (cached) {
      setOverviewResult(cached);
      setOverviewLoading(false);
      return;
    }

    setOverviewLoading(true);
    Promise.all(days.map((day) => loadDayLegs(day)))
      .then((perDay) => {
        if (id !== overviewRequestId.current) return;
        const data = buildOverview(
          days,
          perDay.map((d) => d.legs),
          worstMode(perDay.map((d) => d.mode)),
        );
        rememberOverview(data);
        setOverviewResult(data);
      })
      .catch((e) => {
        if (id !== overviewRequestId.current) return;
        setOverviewError(errorMessage(e));
      })
      .finally(() => {
        if (id === overviewRequestId.current) setOverviewLoading(false);
      });
  }, [overview, days, currentOverviewKey, loadDayLegs, rememberOverview]);

  // ---------- 최적 순서 (지금 일차) ----------
  const canOptimize = !overview && places.length >= MIN_PLACES_FOR_OPTIMIZE;

  const optimizeOrder = useCallback(async () => {
    if (overview || places.length < MIN_PLACES_FOR_OPTIMIZE) return;
    const id = ++requestId.current;
    const dayIndex = activeDay;
    const snapshot = [...places];

    setLoading(true);
    setError(null);
    try {
      const result = await fetchRoute(snapshot, true);
      if (id !== requestId.current) return;

      const newOrder = buildStops(snapshot, result);
      if (newOrder.length !== snapshot.length) {
        throw new Error('최적 순서를 계산하지 못했습니다.');
      }

      // 이미 받은 결과를 쓰므로, 목록 변경으로 인한 재요청은 건너뛴다.
      const data: RouteData = { result, stops: newOrder };
      skipFetch.current = true;
      setDays((prev) => replaceDay(prev, dayIndex, newOrder));
      rememberRoute(routeKey(newOrder), data);
      setRouteData(data);
    } catch (e) {
      if (id !== requestId.current) return;
      setError(errorMessage(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [overview, places, activeDay, rememberRoute]);

  // 목록과 경로가 일치할 때만 구간 정보를 보여 준다.
  const inSync = useMemo(
    () =>
      routeData !== null &&
      routeData.stops.length === places.length &&
      routeData.stops.every((s, i) => s.placeId === places[i].placeId),
    [routeData, places],
  );

  return {
    days,
    places,
    activeDay,
    dayCount: days.length,
    totalPlaces,
    routeData,
    loading,
    splitting,
    error,
    inSync,
    canOptimize,
    overview,
    overviewData,
    overviewLoading,
    overviewError,
    tripId,
    tripTitle,
    destination,
    startDate,
    arrivalTime,
    departureTime,
    dayStartTime,
    arrivalBufferMinutes,
    departureBufferMinutes,
    airport,
    lodgings,
    setLodging,
    applyTripSettings,
    startNewTrip,
    hasPlace,
    addPlace,
    removePlace,
    movePlace,
    moveToDay,
    setDwell,
    selectDay,
    showOverview,
    addDay,
    removeDay,
    clearAll,
    optimizeOrder,
    splitIntoDays,
    markSaved,
    loadDays,
  };
}