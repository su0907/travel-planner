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
  layoutKey,
  POOL_DAY,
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
import {
  dayAnchors,
  fitLodgings,
  removeLodgingAt,
  setLodgingFrom,
  type Lodgings,
} from '@/lib/lodging';
import { buildLoadNotes } from '@/lib/load';
import { buildOverview, overviewKey, worstMode, type OverviewData } from '@/lib/overview';
import { daysBetween } from '@/lib/schedule';
import { buildStops, type RouteData } from '@/lib/route';
import { applyPlan, planRecommend, type PinKind, type Pins } from '@/lib/recommend';

/** 추천 순서 미리보기. 적용하기 전에는 일정(days)이 바뀌지 않는다. */
export type OrderPreview = {
  dayIndex: number;
  before: Place[];
  after: Place[];
  /** 지금 순서와 추천 순서가 같은지 */
  same: boolean;
  /** 추천 순서의 거리·시간(일정에 없는 출발·도착 지점까지의 구간을 포함한다) */
  distanceMeters: number;
  durationSeconds: number;
};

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
 * - previewOrder()는 지금 일차의 추천 순서를 계산해 미리 보여 준다(일정은 그대로). applyPreview()로 적용하고 undoOrder()로 되돌린다.
 *   출발·도착은 고정한 장소(pins) > 공항·숙소 > 지금 첫·마지막 장소 순으로 정해진다.
 * - pool 은 아직 일차에 배정하지 않은 장소 보관함이다. 일차가 2개 이상이면 새로 담는 장소는 여기에 쌓이고(activeDay === POOL_DAY 가 이 보관함을 보는 상태),
 *   splitIntoDays()가 보관함과 모든 일차의 장소를 가까운 것끼리 묶어 일차를 새로 만든다. undoSplit()으로 직전 배분을 되돌린다.
 * - showOverview()는 모든 일차를 한 번에 보는 "전체 일정" 보기로 바꾼다. 경로는 일차별로 따로 구한다
 *   (일차 사이 이동은 계산하지 않고, 이미 계산해 둔 일차의 경로는 다시 요청하지 않고 재사용한다).
 *   전체 보기에서는 목록을 고칠 수 없고, 일차를 고르면 그 일차 보기로 돌아간다.
 * - 저장한 일정과 연결된 경우 tripId/tripTitle을 갖는다(덮어쓰기 저장에 사용).
 * - destination/startDate/arrivalTime/departureTime/공항(airport = 도착 공항, departureAirport = 출발 공항. 출발 공항이 null 이면 도착 공항과 같다)은 여행 정보로, 일차별 숙소(lodgings)는 일차와 함께 저장한다.
 *   dayStartTime 과 공항 여유 시간(arrivalBufferMinutes/departureBufferMinutes)은 이번 실행에서만 기억하는 설정이다.
 * - 여행 종료 날짜는 따로 두지 않는다. 시작 날짜 + (일차 수 - 1) 이다.
 *   그래서 일차를 더하거나 지우면 종료 날짜도 따라간다.
 * - startNewTrip()은 새 여행을 시작한다(기간만큼 빈 일차를 만든다).
 * - applyTripSettings()는 달력에서 고른 기간으로 일차 수를 맞춘다(줄어들면 장소는 마지막 일차로 합친다).
 */
export function useItinerary() {
  const requestId = useRef(0);
  const routeCache = useRef(new Map<string, RouteData>());

  const overviewRequestId = useRef(0);
  const overviewCache = useRef(new Map<string, OverviewData>());

  const [days, setDays] = useState<Days>([[]]);
  const [pool, setPool] = useState<Place[]>([]);
  const [activeDayRaw, setActiveDay] = useState(0);
  // 자동 배분 직전 상태(한 단계). 배분 직후 모양과 같을 때만 되돌릴 수 있다.
  const [splitUndo, setSplitUndo] = useState<{
    days: Days;
    pool: Place[];
    afterKey: string;
    /** 배분 결과에 대한 안내(첫날·마지막 날이 짧다, 장소가 너무 많다 등) */
    notes: string[];
  } | null>(null);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 순서 고정(장소 id → 첫/마지막). 추천 순서가 그 자리를 옮기지 않는다. 이번 실행에서만 기억한다.
  const [pins, setPins] = useState<Pins>({});
  const [previewRaw, setPreviewRaw] = useState<OrderPreview | null>(null);
  const [undoInfo, setUndoInfo] = useState<{ dayIndex: number; before: Place[]; after: Place[] } | null>(null);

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
  const [departureAirport, setDepartureAirport] = useState<Place | null>(null);
  const [lodgingsRaw, setLodgingsRaw] = useState<Lodgings>([]);
  const [arrivalBufferMinutes, setArrivalBufferMinutes] = useState(DEFAULT_ARRIVAL_BUFFER_MINUTES);
  const [departureBufferMinutes, setDepartureBufferMinutes] = useState(
    DEFAULT_DEPARTURE_BUFFER_MINUTES,
  );

  // 보관함을 보고 있으면 activeDay 는 POOL_DAY(-1). 보관함은 일차가 아니라서 경로·숙소·추천 순서가 없다.
  const inPool = activeDayRaw === POOL_DAY;
  const activeDay = inPool ? POOL_DAY : clampDay(activeDayRaw, days);
  const places = inPool ? pool : days[activeDay];
  const totalPlaces = totalPlaceCount(days) + pool.length;
  const poolCount = pool.length;

  // ---------- 저장하지 않은 변경 ----------
  // 저장·불러오기·새 여행 직후의 모습을 기준으로 삼고, 일정이나 여행 정보가 달라지면 dirty 가 된다.
  const signature = useMemo(
    () =>
      JSON.stringify([
        days.map((day) => day.map((p) => [p.placeId, p.dwellMinutes ?? null])),
        pool.map((p) => [p.placeId, p.dwellMinutes ?? null]),
        lodgingsRaw.map((p) => p?.placeId ?? null),
        airport?.placeId ?? null,
        departureAirport?.placeId ?? null,
        startDate,
        arrivalTime,
        departureTime,
        destination,
      ]),
    [days, pool, lodgingsRaw, airport, departureAirport, startDate, arrivalTime, departureTime, destination],
  );
  const signatureRef = useRef(signature);
  signatureRef.current = signature;
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  // true 이면 다음 렌더 직후의 상태를 "저장된 모습"으로 삼는다(불러오기·새 여행·전체 삭제 직후).
  const markCleanNext = useRef(true);
  useEffect(() => {
    if (markCleanNext.current) {
      markCleanNext.current = false;
      setSavedSignature(signature);
    }
  });
  const dirty = savedSignature !== null && savedSignature !== signature;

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
    (placeId: string) => containsPlace(days, placeId) || pool.some((p) => p.placeId === placeId),
    [days, pool],
  );

  /**
   * 장소를 담는다. 일차가 하나뿐이면 그 일차에, 2개 이상이면 아직 일차에 배정하지 않은 보관함에 담는다
   * (자동 배분으로 일차에 나누거나, ⇄ 로 직접 옮긴다). 전체 보기 중이면 보기를 풀고 담는다.
   */
  const addPlace = useCallback(
    (place: Place) => {
      if (containsPlace(days, place.placeId) || pool.some((p) => p.placeId === place.placeId)) return;
      setOverviewRequested(false);
      if (days.length > 1) {
        setPool((prev) => [...prev, place]);
      } else {
        setDays((prev) => addPlaceToDay(prev, 0, place));
        setActiveDay(0);
      }
    },
    [days, pool],
  );

  const removePlace = useCallback(
    (placeId: string) => {
      if (inPool) {
        setPool((prev) => prev.filter((p) => p.placeId !== placeId));
      } else {
        setDays((prev) => removePlaceFromDay(prev, activeDay, placeId));
      }
    },
    [activeDay, inPool],
  );

  const movePlace = useCallback(
    (index: number, direction: -1 | 1) => {
      if (inPool) {
        setPool((prev) => movePlaceInDay([prev], 0, index, direction)[0]);
      } else {
        setDays((prev) => movePlaceInDay(prev, activeDay, index, direction));
      }
    },
    [activeDay, inPool],
  );

  /** 지금 보고 있는 곳(일차 또는 보관함)의 장소를 다른 일차(0부터)의 맨 끝으로 옮긴다. */
  const moveToDay = useCallback(
    (placeId: string, toDay: number) => {
      if (inPool) {
        const place = pool.find((p) => p.placeId === placeId);
        if (!place || toDay < 0 || toDay >= days.length) return;
        setPool((prev) => prev.filter((p) => p.placeId !== placeId));
        setDays((prev) => addPlaceToDay(prev, toDay, place));
      } else {
        setDays((prev) => movePlaceToDay(prev, activeDay, placeId, toDay));
      }
    },
    [activeDay, inPool, pool, days.length],
  );

  /** 지금 일차의 장소를 일차에서 빼 보관함(미배정)으로 보낸다. */
  const moveToPool = useCallback(
    (placeId: string) => {
      if (inPool) return;
      const place = days[activeDay]?.find((p) => p.placeId === placeId);
      if (!place) return;
      setDays((prev) => removePlaceFromDay(prev, activeDay, placeId));
      setPool((prev) => [...prev, place]);
    },
    [activeDay, inPool, days],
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
    markCleanNext.current = true;
    setDays([[]]);
    setPool([]);
    setSplitUndo(null);
    setActiveDay(0);
    setPins({});
    setPreviewRaw(null);
    setUndoInfo(null);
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
    setDepartureAirport(null);
    setLodgingsRaw([]);
  }, []);

  // ---------- 저장 연결 ----------
  const markSaved = useCallback((id: number, title: string) => {
    setSavedSignature(signatureRef.current);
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
      extra: {
        airport: Place | null;
        departureAirport: Place | null;
        lodgings: Lodgings;
        pool: Place[];
      },
    ) => {
      setDays(next.length > 0 ? next : [[]]);
      markCleanNext.current = true;
      setPool(extra.pool);
      setSplitUndo(null);
      setActiveDay(0);
      setPins({});
      setPreviewRaw(null);
      setUndoInfo(null);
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
      setDepartureAirport(extra.departureAirport);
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
      markCleanNext.current = true;
      setPool([]);
      setSplitUndo(null);
      setActiveDay(0);
      setPins({});
      setPreviewRaw(null);
      setUndoInfo(null);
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
      setDepartureAirport(null);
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
      departureAirport: Place | null;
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
      setDepartureAirport(settings.departureAirport);
      return resized.moved;
    },
    [days],
  );

  // ---------- 일차 나누기 ----------
  /**
   * 보관함과 모든 일차의 장소를 dayCount 개의 일차로 나눈다. 지금의 일차 구성은 바뀌고 보관함은 비워진다.
   * 직전 상태는 한 단계 기억해 둬서 undoSplit()으로 되돌릴 수 있다.
   */
  const splitIntoDays = useCallback(
    async (dayCount: number) => {
      const all = [...pool, ...days.flat()];
      if (all.length < 2) return;
      const before = { days, pool };

      setSplitting(true);
      setError(null);
      try {
        // 첫날은 도착 공항(없으면 첫 숙소)에서 가깝게, 마지막 날은 출발 공항에서 가깝게 일차를 정한다.
        const startAt =
          arrivalTime !== null && airport !== null ? airport : (lodgings[0] ?? null);
        const endAirport = departureAirport ?? airport;
        const endAt = departureTime !== null && endAirport !== null ? endAirport : null;
        const groups = await splitPlaces(all, dayCount, {
          start: startAt && { latitude: startAt.latitude, longitude: startAt.longitude },
          end: endAt && { latitude: endAt.latitude, longitude: endAt.longitude },
        });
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
        setPool([]);
        setActiveDay(0);
        setOverviewRequested(next.length > 1);
        setSplitUndo({
          ...before,
          afterKey: layoutKey(next, []),
          notes: buildLoadNotes(next, {
            dayStartTime,
            arrivalTime,
            departureTime,
            arrivalBufferMinutes,
            departureBufferMinutes,
          }),
        });
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setSplitting(false);
      }
    },
    [
      days,
      pool,
      startDate,
      arrivalTime,
      departureTime,
      airport,
      departureAirport,
      lodgings,
      dayStartTime,
      arrivalBufferMinutes,
      departureBufferMinutes,
    ],
  );

  // 배분한 뒤 일차 구성을 더 고치지 않았을 때만 되돌릴 수 있다.
  const canUndoSplit = splitUndo !== null && layoutKey(days, pool) === splitUndo.afterKey;

  const splitNotes = canUndoSplit && splitUndo !== null ? splitUndo.notes : [];

  /** 직전 자동 배분을 되돌린다(배분 전의 일차 구성과 보관함으로 돌아간다). */
  const undoSplit = useCallback(() => {
    if (splitUndo === null) return;
    setDays(splitUndo.days);
    setPool(splitUndo.pool);
    setActiveDay(splitUndo.pool.length > 0 && splitUndo.days.length > 1 ? POOL_DAY : 0);
    setOverviewRequested(false);
    setSplitUndo(null);
  }, [splitUndo]);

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
    const id = ++requestId.current;
    setError(null);

    // 보관함은 순서가 정해진 일정이 아니라서 경로를 구하지 않는다.
    if (inPool || places.length < 2) {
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
  }, [places, inPool, rememberRoute]);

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

  // ---------- 추천 순서 (지금 일차) ----------
  /** 지금 일차의 출발·도착 지점(공항·숙소). 정하지 않았거나 해당하지 않으면 null. */
  const endpoints = useMemo(() => {
    const anchors = dayAnchors(
      days.length,
      lodgings.map((l) => l?.placeId ?? null),
      airport?.placeId ?? null,
      (departureAirport ?? airport)?.placeId ?? null,
      arrivalTime,
      departureTime,
    )[activeDay];
    const start =
      anchors?.startPlaceId == null ? null : activeDay === 0 ? airport : (lodgings[activeDay - 1] ?? null);
    const end = anchors?.endPlaceId == null ? null : (departureAirport ?? airport);
    return { start, end };
  }, [days.length, lodgings, airport, departureAirport, arrivalTime, departureTime, activeDay]);

  const plan = useMemo(
    () => planRecommend(places, pins, endpoints.start, endpoints.end),
    [places, pins, endpoints],
  );
  const canOptimize = !overview && !inPool && plan !== null;

  /** 지금 일차의 장소 하나를 첫/마지막으로 고정하거나(같은 종류를 이미 고정한 장소는 풀린다) 해제한다. */
  const setPin = useCallback(
    (placeId: string, kind: PinKind | null) =>
      setPins((prev) => {
        const next: Pins = { ...prev };
        delete next[placeId];
        if (kind !== null) {
          for (const p of places) {
            if (next[p.placeId] === kind) delete next[p.placeId];
          }
          next[placeId] = kind;
        }
        return next;
      }),
    [places],
  );

  /** 추천 순서를 계산해 미리 보여 준다. 일정은 바꾸지 않는다. */
  const previewOrder = useCallback(async () => {
    if (overview || inPool || plan === null) return;
    const id = ++requestId.current;
    const dayIndex = activeDay;
    const before = [...places];

    setLoading(true);
    setError(null);
    setPreviewRaw(null);
    try {
      const result = await fetchRoute(plan.snapshot, true);
      if (id !== requestId.current) return;

      const stops = buildStops(plan.snapshot, result);
      const after = applyPlan(stops, plan);
      if (stops.length !== plan.snapshot.length || after.length !== before.length) {
        throw new Error('추천 순서를 계산하지 못했습니다.');
      }
      setPreviewRaw({
        dayIndex,
        before,
        after,
        same: routeKey(after) === routeKey(before),
        distanceMeters: result.totalDistanceMeters,
        durationSeconds: result.totalDurationSeconds,
      });
    } catch (e) {
      if (id !== requestId.current) return;
      setError(errorMessage(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [overview, inPool, plan, places, activeDay]);

  // 일차나 장소가 바뀐 뒤에는 오래된 미리보기를 보여 주지 않는다.
  const preview =
    previewRaw !== null &&
    previewRaw.dayIndex === activeDay &&
    routeKey(previewRaw.before) === routeKey(places)
      ? previewRaw
      : null;

  const cancelPreview = useCallback(() => setPreviewRaw(null), []);

  /** 미리보기의 추천 순서를 적용한다. 되돌리기용으로 이전 순서를 기억한다. */
  const applyPreview = useCallback(() => {
    if (preview === null || preview.same) {
      setPreviewRaw(null);
      return;
    }
    const { dayIndex, before, after } = preview;
    setDays((prev) => replaceDay(prev, dayIndex, after));
    setUndoInfo({ dayIndex, before, after });
    setPreviewRaw(null);
  }, [preview]);

  // 적용한 뒤 그 일차를 더 고치지 않았을 때만 되돌릴 수 있다.
  const canUndo =
    undoInfo !== null &&
    !overview &&
    routeKey(days[undoInfo.dayIndex] ?? []) === routeKey(undoInfo.after);

  const undoOrder = useCallback(() => {
    if (undoInfo === null) return;
    const { dayIndex, before } = undoInfo;
    setDays((prev) => replaceDay(prev, dayIndex, before));
    setUndoInfo(null);
  }, [undoInfo]);

  // 목록과 경로가 일치할 때만 구간 정보를 보여 준다.
  const inSync = useMemo(
    () =>
      routeData !== null &&
      routeData.stops.length === places.length &&
      routeData.stops.every((s, i) => s.placeId === places[i].placeId),
    [routeData, places],
  );

  return {
    dirty,
    days,
    places,
    activeDay,
    inPool,
    pool,
    poolCount,
    dayCount: days.length,
    totalPlaces,
    routeData,
    loading,
    splitting,
    error,
    inSync,
    canOptimize,
    pins,
    setPin,
    preview,
    previewOrder,
    cancelPreview,
    applyPreview,
    canUndo,
    undoOrder,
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
    departureAirport,
    lodgings,
    setLodging,
    applyTripSettings,
    startNewTrip,
    hasPlace,
    addPlace,
    removePlace,
    movePlace,
    moveToDay,
    moveToPool,
    setDwell,
    selectDay,
    showOverview,
    addDay,
    removeDay,
    clearAll,
    splitIntoDays,
    canUndoSplit,
    undoSplit,
    splitNotes,
    markSaved,
    loadDays,
  };
}
