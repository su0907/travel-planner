import type { Place } from '@/lib/api';

/** 순서 고정 종류. 'first' = 그 일차의 첫 장소, 'last' = 마지막 장소. */
export type PinKind = 'first' | 'last';
export type Pins = Record<string, PinKind>;

/** 서버가 최적화하려면 출발 + 경유 2곳 이상 + 도착 = 4곳 이상이어야 의미가 있다. */
export const MIN_STOPS_FOR_RECOMMEND = 4;

/** 추천 순서를 구하려고 서버에 보낼 목록과, 결과에서 떼어 낼 지점 정보 */
export type RecommendPlan = {
  /** 서버에 보낼 목록: [고정 출발, ...가운데(최적화 대상), 고정 도착] */
  snapshot: Place[];
  /** 맨 앞이 일정에 없는 출발 지점(공항·숙소)이라 결과에서 떼어 내야 하는지 */
  dropFirst: boolean;
  /** 맨 뒤가 일정에 없는 도착 지점이라 결과에서 떼어 내야 하는지 */
  dropLast: boolean;
};

/**
 * 하루의 추천 순서 계산 계획을 세운다. 계획을 세울 수 없으면 null.
 * 출발 고정 우선순위: ① 첫 장소로 고정한 곳 ② 출발 지점(1일차 공항·이후 전날 숙소) ③ 지금 첫 장소
 * 도착 고정 우선순위: ① 마지막으로 고정한 곳 ② 도착 지점(마지막 날 공항·그날 밤 숙소) ③ 지금 마지막 장소
 */
export function planRecommend(
  places: Place[],
  pins: Pins,
  startAnchor: Place | null,
  endAnchor: Place | null,
): RecommendPlan | null {
  const inDay = (anchor: Place | null) =>
    anchor !== null && places.some((p) => p.placeId === anchor.placeId);

  const firstPin = places.find((p) => pins[p.placeId] === 'first') ?? null;
  const lastPin = places.find((p) => pins[p.placeId] === 'last') ?? null;

  const free = places.filter((p) => p !== firstPin && p !== lastPin);

  let head: Place | null = firstPin;
  let dropFirst = false;
  if (head === null && startAnchor !== null && !inDay(startAnchor)) {
    head = startAnchor;
    dropFirst = true;
  }

  let tail: Place | null = lastPin;
  let dropLast = false;
  if (tail === null && endAnchor !== null && !inDay(endAnchor)) {
    tail = endAnchor;
    dropLast = true;
  }

  if (head === null) head = free.shift() ?? null;
  if (tail === null) tail = free.pop() ?? null;
  if (head === null || tail === null) return null;

  const snapshot = [head, ...free, tail];
  if (snapshot.length < MIN_STOPS_FOR_RECOMMEND) return null;
  return { snapshot, dropFirst, dropLast };
}

/** 서버가 정한 방문 순서(stops)에서 일정에 없는 출발·도착 지점을 떼어 낸다. */
export function applyPlan(stops: Place[], plan: RecommendPlan): Place[] {
  let result = stops;
  if (plan.dropFirst) result = result.slice(1);
  if (plan.dropLast) result = result.slice(0, -1);
  return result;
}
