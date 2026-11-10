import type { Days } from '@/lib/days';
import {
  buildOverview,
  planChunks,
  worstMode,
  type OverviewData,
} from '@/lib/overview';

export type Place = {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

export type Leg = {
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string;
};

/** 경로를 어떻게 얻었는지. DRIVE=자동차, WALK=도보, ESTIMATED=직선 거리 기반 예상. */
export type RouteMode = 'DRIVE' | 'WALK' | 'ESTIMATED';

export type RouteResult = {
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  optimizedOrder: number[];
  legs: Leg[];
  /** 서버가 알려 주는 경로 방식. 없으면 DRIVE로 본다. */
  mode?: RouteMode;
};

/** 서버가 Place Details로 채워 주는 장소 정보. 조회에 실패하면 name 등이 null. */
export type TripPlace = {
  placeId: string;
  name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type TripSummary = {
  id: number;
  title: string;
  updatedAt: string;
  dayCount: number;
  stopCount: number;
};

export type TripDetail = {
  id: number;
  title: string;
  updatedAt: string;
  /** 목적지 이름(예: 오키나와). 정하지 않았으면 null. */
  destination: string | null;
  /** 여행 시작 날짜(yyyy-MM-dd). 정하지 않았으면 null. */
  startDate: string | null;
  /** 1일차 공항 도착 시각(목적지 현지). 서버가 "HH:mm:ss" 로 보낼 수 있다. */
  arrivalTime: string | null;
  /** 마지막 날 공항 출발 시각(목적지 현지). */
  departureTime: string | null;
  days: {
    dayNumber: number;
    stops: { order: number; place: TripPlace }[];
  }[];
};

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.message ?? `서버 오류 (${res.status})`);
  }
  return data as T;
}

// ===== 장소 검색 =====

export async function searchPlaces(query: string): Promise<Place[]> {
  const data = await request<{ places: Place[] }>('POST', '/api/places/search', {
    query,
    maxResults: 10,
  });
  return data.places ?? [];
}

// ===== 경로 =====

/**
 * places[0] = 출발, places[last] = 도착, 가운데 = 경유지.
 * optimize=true  : 서버가 경유지 순서를 최적화한다(경유지 2개 이상일 때).
 * optimize=false : 전달한 순서 그대로 경로를 계산한다.
 */
export async function fetchRoute(
  places: Place[],
  optimize = false,
): Promise<RouteResult> {
  if (places.length < 2) {
    throw new Error('장소를 2곳 이상 선택해 주세요.');
  }
  const origin = places[0];
  const destination = places[places.length - 1];
  const middle = places.slice(1, -1);

  return request<RouteResult>('POST', '/api/routes', {
    origin: { placeId: origin.placeId },
    destination: { placeId: destination.placeId },
    intermediates: middle.map((p) => ({ placeId: p.placeId })),
    optimize,
  });
}

/**
 * 모든 일차를 순서대로 이어서 한 번에 경로를 구한다. 일차 사이 이동 구간도 함께 나온다.
 * 서버는 한 번에 최대 27곳까지만 계산하므로, 그보다 많으면 구간을 나눠(끝 장소 하나를 겹쳐서) 요청한다.
 */
export async function fetchOverview(days: Days): Promise<OverviewData> {
  const sequence = days.flat();
  if (sequence.length < 2) {
    throw new Error('전체 일정을 보려면 장소를 2곳 이상 담아 주세요.');
  }

  const results = await Promise.all(
    planChunks(sequence.length).map(([start, end]) =>
      fetchRoute(sequence.slice(start, end + 1), false),
    ),
  );

  const legs = results.flatMap((r) => r.legs);
  const mode = worstMode(results.map((r) => r.mode ?? 'DRIVE'));
  return buildOverview(days, legs, mode);
}

// ===== 일차 나누기 =====

/**
 * 장소들을 가까운 것끼리 dayCount 개의 일차로 나눈다(서버의 균형 K-means).
 * @returns 일차 순서대로 placeId 목록. 일차 안의 순서는 아직 정해지지 않은 상태.
 */
export async function splitPlaces(places: Place[], dayCount: number): Promise<string[][]> {
  const data = await request<{ days: { dayNumber: number; placeIds: string[] }[] }>(
    'POST',
    '/api/cluster',
    {
      dayCount,
      places: places.map((p) => ({
        placeId: p.placeId,
        latitude: p.latitude,
        longitude: p.longitude,
      })),
    },
  );
  return [...data.days].sort((a, b) => a.dayNumber - b.dayNumber).map((d) => d.placeIds);
}

// ===== 영업시간 확인 =====

/** OPEN=영업 중 / CLOSES_DURING_VISIT=머무는 중 마감 / CLOSED=영업 안 함 / UNKNOWN=정보 없음 */
export type ScheduleStatus = 'OPEN' | 'CLOSES_DURING_VISIT' | 'CLOSED' | 'UNKNOWN';

export type ScheduleStop = {
  placeId: string;
  name: string | null;
  /** 도착 날짜(yyyy-MM-dd, 목적지 현지). 늦게까지 이어지면 일차 날짜의 다음 날이 될 수 있다. */
  date: string;
  arrivalTime: string;
  departureTime: string;
  status: ScheduleStatus;
  /** 도착한 날의 영업시간. 예) "09:00~18:00", "휴무". 정보가 없으면 null. */
  hoursText: string | null;
  /** 월~일 요일별 영업시간 7개. 예) "월 09:00~18:00". 정보가 없으면 null. */
  weeklyHours: string[] | null;
  minutesUntilClose: number | null;
  message: string;
};

export type ScheduleResult = {
  startDate: string;
  summary: { open: number; closesDuringVisit: number; closed: number; unknown: number };
  days: { dayNumber: number; date: string; stops: ScheduleStop[] }[];
};

export type ScheduleRequest = {
  startDate: string;
  dayStartTime: string;
  defaultDwellMinutes: number;
  days: { dayNumber: number; stops: { placeId: string }[] }[];
};

/**
 * 일정의 도착 시각을 계산하고, 장소별로 그 시각에 영업 중인지 확인한다.
 * 이동 시간은 서버가 경로를 계산해서 쓴다.
 */
export function validateSchedule(body: ScheduleRequest): Promise<ScheduleResult> {
  return request<ScheduleResult>('POST', '/api/schedule/validate', body);
}

// ===== 일정 저장 (placeId만 저장) =====

/** 일정과 함께 저장하는 여행 정보. 종료 날짜는 저장하지 않고 일차 수로 계산한다. */
export type TripInfo = {
  destination: string | null;
  startDate: string | null;
  arrivalTime: string | null;
  departureTime: string | null;
};

/** days[0] = 1일차. 일차 번호는 순서대로 1부터 매긴다. */
function toSaveBody(title: string, days: string[][], info: TripInfo) {
  return {
    title,
    destination: info.destination,
    startDate: info.startDate,
    arrivalTime: info.arrivalTime,
    departureTime: info.departureTime,
    days: days.map((placeIds, index) => ({ dayNumber: index + 1, placeIds })),
  };
}

export function listTrips(): Promise<TripSummary[]> {
  return request<TripSummary[]>('GET', '/api/trips');
}

export function getTrip(id: number): Promise<TripDetail> {
  return request<TripDetail>('GET', `/api/trips/${id}`);
}

export function createTrip(
  title: string,
  days: string[][],
  info: TripInfo,
): Promise<TripSummary> {
  return request<TripSummary>('POST', '/api/trips', toSaveBody(title, days, info));
}

export function updateTrip(
  id: number,
  title: string,
  days: string[][],
  info: TripInfo,
): Promise<TripSummary> {
  return request<TripSummary>('PUT', `/api/trips/${id}`, toSaveBody(title, days, info));
}

export function deleteTrip(id: number): Promise<void> {
  return request<void>('DELETE', `/api/trips/${id}`);
}