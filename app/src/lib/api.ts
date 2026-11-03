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

// ===== 일정 저장 (placeId만 저장, 지금은 1일차만 사용) =====

function toSaveBody(title: string, placeIds: string[]) {
  return { title, days: [{ dayNumber: 1, placeIds }] };
}

export function listTrips(): Promise<TripSummary[]> {
  return request<TripSummary[]>('GET', '/api/trips');
}

export function getTrip(id: number): Promise<TripDetail> {
  return request<TripDetail>('GET', `/api/trips/${id}`);
}

export function createTrip(title: string, placeIds: string[]): Promise<TripSummary> {
  return request<TripSummary>('POST', '/api/trips', toSaveBody(title, placeIds));
}

export function updateTrip(
  id: number,
  title: string,
  placeIds: string[],
): Promise<TripSummary> {
  return request<TripSummary>('PUT', `/api/trips/${id}`, toSaveBody(title, placeIds));
}

export function deleteTrip(id: number): Promise<void> {
  return request<void>('DELETE', `/api/trips/${id}`);
}