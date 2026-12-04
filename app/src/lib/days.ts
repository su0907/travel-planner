import type { Place } from '@/lib/api';

/** 일차별 장소 목록. days[0] = 1일차. 항상 1개 이상의 일차(비어 있어도)를 가진다. */
export type Days = Place[][];

export const MAX_DAYS = 30;

/** 일차가 아니라 "아직 일차에 배정하지 않은 장소 보관함"을 보고 있다는 표시(activeDay 값). */
export const POOL_DAY = -1;

// 아래 함수들은 모두 새 배열을 돌려주고, 바뀌지 않은 일차는 같은 배열(참조)을 그대로 둔다.
// 바뀐 게 없으면 입력을 그대로 돌려준다. (화면이 불필요하게 다시 계산되지 않도록)

/** 일차 구성(장소 순서까지)을 한 문자열로. 자동 배분 되돌리기가 "배분 직후 그대로인지" 비교하는 데 쓴다. */
export function layoutKey(days: Days, pool: Place[]): string {
  return `${days.map((day) => day.map((p) => p.placeId).join(',')).join('/')}#${pool
    .map((p) => p.placeId)
    .join(',')}`;
}

export function totalPlaceCount(days: Days): number {
  return days.reduce((sum, day) => sum + day.length, 0);
}

/** 어느 일차에든 이미 담겨 있는지 */
export function containsPlace(days: Days, placeId: string): boolean {
  return days.some((day) => day.some((p) => p.placeId === placeId));
}

/** 일차 번호(0부터)를 범위 안으로 맞춘다. */
export function clampDay(index: number, days: Days): number {
  return Math.max(0, Math.min(index, days.length - 1));
}

function replaceAt<T>(list: T[], index: number, value: T): T[] {
  const next = [...list];
  next[index] = value;
  return next;
}

/** 한 일차의 장소 목록을 통째로 바꾼다. */
export function replaceDay(days: Days, dayIndex: number, places: Place[]): Days {
  if (dayIndex < 0 || dayIndex >= days.length) return days;
  return replaceAt(days, dayIndex, places);
}

/** 일차 끝에 장소를 추가한다. 이미 어느 일차에든 있으면 무시한다. */
export function addPlaceToDay(days: Days, dayIndex: number, place: Place): Days {
  if (dayIndex < 0 || dayIndex >= days.length) return days;
  if (containsPlace(days, place.placeId)) return days;
  return replaceAt(days, dayIndex, [...days[dayIndex], place]);
}

export function removePlaceFromDay(days: Days, dayIndex: number, placeId: string): Days {
  const day = days[dayIndex];
  if (!day || !day.some((p) => p.placeId === placeId)) return days;
  return replaceAt(
    days,
    dayIndex,
    day.filter((p) => p.placeId !== placeId),
  );
}

/** 일차 안에서 장소를 위(-1) 또는 아래(+1)로 한 칸 옮긴다. */
export function movePlaceInDay(
  days: Days,
  dayIndex: number,
  index: number,
  direction: -1 | 1,
): Days {
  const day = days[dayIndex];
  if (!day) return days;
  const target = index + direction;
  if (index < 0 || index >= day.length || target < 0 || target >= day.length) return days;

  const next = [...day];
  [next[index], next[target]] = [next[target], next[index]];
  return replaceAt(days, dayIndex, next);
}

/** 장소를 다른 일차의 맨 끝으로 옮긴다. */
export function movePlaceToDay(
  days: Days,
  fromIndex: number,
  placeId: string,
  toIndex: number,
): Days {
  if (fromIndex === toIndex) return days;
  const from = days[fromIndex];
  const to = days[toIndex];
  if (!from || !to) return days;

  const place = from.find((p) => p.placeId === placeId);
  if (!place) return days;

  const next = [...days];
  next[fromIndex] = from.filter((p) => p.placeId !== placeId);
  next[toIndex] = [...to, place];
  return next;
}

/**
 * 장소의 체류 시간(분)을 바꾼다. minutes 가 null 이면 정하지 않은 상태(기본값)로 되돌린다.
 * 장소가 없거나 값이 그대로면 입력을 그대로 돌려준다.
 */
export function setPlaceDwell(days: Days, placeId: string, minutes: number | null): Days {
  for (let dayIndex = 0; dayIndex < days.length; dayIndex++) {
    const index = days[dayIndex].findIndex((p) => p.placeId === placeId);
    if (index < 0) continue;

    const place = days[dayIndex][index];
    if ((place.dwellMinutes ?? null) === minutes) return days;

    const { dwellMinutes: _removed, ...rest } = place;
    const updated: Place = minutes === null ? rest : { ...rest, dwellMinutes: minutes };
    return replaceAt(days, dayIndex, replaceAt(days[dayIndex], index, updated));
  }
  return days;
}

export function addEmptyDay(days: Days): Days {
  return days.length >= MAX_DAYS ? days : [...days, []];
}

/** 일차를 지운다(그 일차의 장소도 함께). 마지막 하나는 지울 수 없다. */
export function removeDayAt(days: Days, dayIndex: number): Days {
  if (days.length <= 1 || dayIndex < 0 || dayIndex >= days.length) return days;
  return days.filter((_, i) => i !== dayIndex);
}

/**
 * 일차 수를 count 로 맞춘다(1~MAX_DAYS).
 * 늘리면 끝에 빈 일차를 붙이고, 줄이면 없어지는 일차의 장소를 새 마지막 일차 뒤로 합친다.
 * moved: 합쳐 옮겨진 장소 수(줄일 때만 생긴다).
 */
export function resizeDays(days: Days, count: number): { days: Days; moved: number } {
  const target = Math.max(1, Math.min(MAX_DAYS, Math.floor(count)));
  if (target === days.length) return { days, moved: 0 };

  if (target > days.length) {
    const extra: Days = Array.from({ length: target - days.length }, () => []);
    return { days: [...days, ...extra], moved: 0 };
  }

  const kept = days.slice(0, target);
  const overflow = days.slice(target).flat();
  kept[target - 1] = [...kept[target - 1], ...overflow];
  return { days: kept, moved: overflow.length };
}

/** 같은 순서의 장소 목록이면 같은 값. 계산한 경로를 다시 쓰기 위한 키. */
export function routeKey(places: Place[]): string {
  return places.map((p) => p.placeId).join('|');
}

/** 일차 나누기 입력창에 미리 채울 일수. 하루 4곳 안팎을 기본으로 한다. */
export function suggestDayCount(totalPlaces: number, currentDayCount: number): number {
  const maxDays = Math.max(1, Math.min(MAX_DAYS, totalPlaces));
  const wanted = currentDayCount > 1 ? currentDayCount : Math.ceil(totalPlaces / 4);
  return Math.max(1, Math.min(wanted, maxDays));
}