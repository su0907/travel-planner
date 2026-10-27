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

export type RouteResult = {
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  optimizedOrder: number[];
  legs: Leg[];
};

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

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

export async function searchPlaces(query: string): Promise<Place[]> {
  const data = await post<{ places: Place[] }>('/api/places/search', {
    query,
    maxResults: 10,
  });
  return data.places ?? [];
}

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

  return post<RouteResult>('/api/routes', {
    origin: { placeId: origin.placeId },
    destination: { placeId: destination.placeId },
    intermediates: middle.map((p) => ({ placeId: p.placeId })),
    optimize,
  });
}