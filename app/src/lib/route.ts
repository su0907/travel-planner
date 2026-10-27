import type { Place, RouteResult } from '@/lib/api';

export type LatLng = { latitude: number; longitude: number };

/** 경로 결과와, 그 경로가 계산된 시점의 방문 순서(장소 목록) */
export type RouteData = { result: RouteResult; stops: Place[] };

export const LEG_COLORS = ['#1d4ed8', '#16a34a', '#ea580c', '#9333ea'];

/** 최적 순서 정렬이 의미 있으려면 출발 + 경유 2개 이상 + 도착 = 4곳 이상 */
export const MIN_PLACES_FOR_OPTIMIZE = 4;

export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

/** 서버가 돌려준 optimizedOrder를 반영한 실제 방문 순서(출발, 경유…, 도착)를 만든다. */
export function buildStops(snapshot: Place[], result: RouteResult): Place[] {
  const middle = snapshot.slice(1, -1);
  const ordered = result.optimizedOrder
    .map((i) => middle[i])
    .filter((p): p is Place => p !== undefined);
  return [snapshot[0], ...ordered, snapshot[snapshot.length - 1]];
}