import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchRoute, type Place } from '@/lib/api';
import {
  buildStops,
  MIN_PLACES_FOR_OPTIMIZE,
  type RouteData,
} from '@/lib/route';

/**
 * 담은 장소 목록(순서 = 방문 순서)과, 그 순서대로 계산한 경로를 관리한다.
 * - 목록이 바뀌면 같은 순서 그대로 경로를 다시 계산한다(optimize=false).
 * - optimizeOrder()를 호출하면 서버가 경유지 순서를 최적화하고 목록 순서도 그에 맞게 바뀐다.
 * - 저장한 일정과 연결된 경우 tripId/tripTitle을 갖는다(덮어쓰기 저장에 사용).
 */
export function useItinerary() {
  const requestId = useRef(0);
  const skipFetch = useRef(false);

  const [places, setPlaces] = useState<Place[]>([]);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 저장한 일정과의 연결
  const [tripId, setTripId] = useState<number | null>(null);
  const [tripTitle, setTripTitle] = useState<string | null>(null);

  // ---------- 목록 조작 ----------
  const hasPlace = useCallback(
    (placeId: string) => places.some((p) => p.placeId === placeId),
    [places],
  );

  const addPlace = useCallback((place: Place) => {
    setPlaces((prev) =>
      prev.some((p) => p.placeId === place.placeId) ? prev : [...prev, place],
    );
  }, []);

  const removePlace = useCallback((placeId: string) => {
    setPlaces((prev) => prev.filter((p) => p.placeId !== placeId));
  }, []);

  const movePlace = useCallback((index: number, direction: -1 | 1) => {
    setPlaces((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }, []);

  /** 전체 삭제. 저장한 일정과의 연결도 끊는다(다음 저장은 새 일정). */
  const clearPlaces = useCallback(() => {
    setPlaces([]);
    setTripId(null);
    setTripTitle(null);
  }, []);

  // ---------- 저장 연결 ----------
  const markSaved = useCallback((id: number, title: string) => {
    setTripId(id);
    setTripTitle(title);
  }, []);

  /** 저장해 둔 일정을 불러와 목록을 통째로 바꾼다. */
  const loadPlaces = useCallback((next: Place[], id: number, title: string) => {
    setPlaces(next);
    setTripId(id);
    setTripTitle(title);
  }, []);

  // ---------- 경로 계산 (목록 순서 그대로) ----------
  useEffect(() => {
    if (skipFetch.current) {
      skipFetch.current = false;
      return;
    }

    const id = ++requestId.current;
    setRouteData(null);
    setError(null);

    if (places.length < 2) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const snapshot = [...places];

    fetchRoute(snapshot, false)
      .then((result) => {
        if (id !== requestId.current) return;
        setRouteData({ result, stops: buildStops(snapshot, result) });
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setError(e instanceof Error ? e.message : '알 수 없는 오류');
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [places]);

  // ---------- 최적 순서 ----------
  const canOptimize = places.length >= MIN_PLACES_FOR_OPTIMIZE;

  const optimizeOrder = useCallback(async () => {
    if (places.length < MIN_PLACES_FOR_OPTIMIZE) return;
    const id = ++requestId.current;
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
      skipFetch.current = true;
      setPlaces(newOrder);
      setRouteData({ result, stops: newOrder });
    } catch (e) {
      if (id !== requestId.current) return;
      setError(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [places]);

  // 목록과 경로가 일치할 때만 구간 정보를 보여 준다.
  const inSync = useMemo(
    () =>
      routeData !== null &&
      routeData.stops.length === places.length &&
      routeData.stops.every((s, i) => s.placeId === places[i].placeId),
    [routeData, places],
  );

  return {
    places,
    routeData,
    loading,
    error,
    inSync,
    canOptimize,
    tripId,
    tripTitle,
    hasPlace,
    addPlace,
    removePlace,
    movePlace,
    clearPlaces,
    optimizeOrder,
    markSaved,
    loadPlaces,
  };
}