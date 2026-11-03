import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchRoute, splitPlaces, type Place } from '@/lib/api';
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
  routeKey,
  totalPlaceCount,
  type Days,
} from '@/lib/days';
import {
  buildStops,
  MIN_PLACES_FOR_OPTIMIZE,
  type RouteData,
} from '@/lib/route';

/** 계산해 둔 경로를 몇 개까지 기억할지 */
const MAX_CACHED_ROUTES = 50;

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
 * - 저장한 일정과 연결된 경우 tripId/tripTitle을 갖는다(덮어쓰기 저장에 사용).
 */
export function useItinerary() {
  const requestId = useRef(0);
  const skipFetch = useRef(false);
  const routeCache = useRef(new Map<string, RouteData>());

  const [days, setDays] = useState<Days>([[]]);
  const [activeDayRaw, setActiveDay] = useState(0);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 저장한 일정과의 연결
  const [tripId, setTripId] = useState<number | null>(null);
  const [tripTitle, setTripTitle] = useState<string | null>(null);

  const activeDay = clampDay(activeDayRaw, days);
  const places = days[activeDay];
  const totalPlaces = totalPlaceCount(days);

  // ---------- 목록 조작 (지금 보고 있는 일차 기준) ----------
  /** 어느 일차에든 담겨 있는지(검색 결과의 "담음" 표시에 사용) */
  const hasPlace = useCallback(
    (placeId: string) => containsPlace(days, placeId),
    [days],
  );

  const addPlace = useCallback(
    (place: Place) => setDays((prev) => addPlaceToDay(prev, activeDay, place)),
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

  // ---------- 일차 조작 ----------
  const selectDay = useCallback((index: number) => setActiveDay(index), []);

  const addDay = useCallback(() => {
    if (days.length >= MAX_DAYS) return;
    setDays((prev) => addEmptyDay(prev));
    setActiveDay(days.length);
  }, [days.length]);

  /** 일차를 지운다(그 일차의 장소도 함께). 마지막 하나는 지울 수 없다. */
  const removeDay = useCallback((index: number) => {
    setDays((prev) => removeDayAt(prev, index));
    setActiveDay((prevActive) => (index < prevActive ? prevActive - 1 : prevActive));
  }, []);

  /** 전체 삭제. 모든 일차를 비우고 저장한 일정과의 연결도 끊는다(다음 저장은 새 일정). */
  const clearAll = useCallback(() => {
    setDays([[]]);
    setActiveDay(0);
    setTripId(null);
    setTripTitle(null);
  }, []);

  // ---------- 저장 연결 ----------
  const markSaved = useCallback((id: number, title: string) => {
    setTripId(id);
    setTripTitle(title);
  }, []);

  /** 저장해 둔 일정을 불러와 일차 전체를 통째로 바꾼다. */
  const loadDays = useCallback((next: Days, id: number, title: string) => {
    setDays(next.length > 0 ? next : [[]]);
    setActiveDay(0);
    setTripId(id);
    setTripTitle(title);
  }, []);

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
        setDays(next);
        setActiveDay(0);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setSplitting(false);
      }
    },
    [days],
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

  // ---------- 최적 순서 (지금 일차) ----------
  const canOptimize = places.length >= MIN_PLACES_FOR_OPTIMIZE;

  const optimizeOrder = useCallback(async () => {
    if (places.length < MIN_PLACES_FOR_OPTIMIZE) return;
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
  }, [places, activeDay, rememberRoute]);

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
    tripId,
    tripTitle,
    hasPlace,
    addPlace,
    removePlace,
    movePlace,
    moveToDay,
    selectDay,
    addDay,
    removeDay,
    clearAll,
    optimizeOrder,
    splitIntoDays,
    markSaved,
    loadDays,
  };
}