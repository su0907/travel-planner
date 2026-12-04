import type { Place } from '@/lib/api';

/**
 * 일차별 "그날 밤 숙소". lodgings[i] = (i+1)일차 밤에 묵는 곳. 정하지 않았으면 null.
 * 다음 날 아침 이 숙소에서 출발한다. 마지막 날 밤은 쓰지 않는다(그날은 공항으로 간다).
 */
export type Lodgings = (Place | null)[];

/** 숙소 목록의 길이를 일차 수(count)에 맞춘다. 모자라면 null 로 채우고, 넘치면 자른다. */
export function fitLodgings(lodgings: Lodgings, count: number): Lodgings {
  if (lodgings.length === count) return lodgings;
  if (lodgings.length > count) return lodgings.slice(0, count);
  return [...lodgings, ...Array.from({ length: count - lodgings.length }, () => null)];
}

/**
 * dayIndex 번째 밤의 숙소를 바꾼다. place 가 null 이면 비운다.
 * 뒤 일차는 비어 있거나 (바꾸기 전) 같은 숙소였다면 함께 바꾼다. 다른 숙소가 나오면 거기서 멈춘다.
 * 그래서 같은 호텔에 계속 묵는 여행은 한 번만 고르면 된다.
 */
export function setLodgingFrom(
  lodgings: Lodgings,
  dayIndex: number,
  place: Place | null,
  count: number,
): Lodgings {
  const next = [...fitLodgings(lodgings, count)];
  if (dayIndex < 0 || dayIndex >= next.length) return lodgings;

  const old = next[dayIndex];
  next[dayIndex] = place;
  for (let i = dayIndex + 1; i < next.length; i++) {
    const current = next[i];
    const follows = current === null ? place !== null : old !== null && current.placeId === old.placeId;
    if (!follows) break;
    next[i] = place;
  }
  return next;
}

/** 일차를 지울 때 그 일차의 숙소도 지운다. */
export function removeLodgingAt(lodgings: Lodgings, index: number): Lodgings {
  if (index < 0 || index >= lodgings.length) return lodgings;
  return lodgings.filter((_, i) => i !== index);
}

/** 하루의 출발지와 마지막으로 갈 곳(placeId). 없으면 null. */
export type DayAnchor = { startPlaceId: string | null; endPlaceId: string | null };

/**
 * 일차마다 출발지와 도착지를 정한다.
 * - 1일차 출발지: 공항(공항을 정했고 도착 시각이 있을 때). 아니면 없음.
 * - 2일차부터 출발지: 전날 밤 숙소(정했을 때).
 * - 마지막 날 도착지: 출발 공항(공항을 정했고 출발 시각이 있을 때). 출발 공항을 따로 정하지 않았다면 도착 공항과 같다. 아니면 없음.
 */
export function dayAnchors(
  dayCount: number,
  lodgingPlaceIds: (string | null)[],
  airportPlaceId: string | null,
  departureAirportPlaceId: string | null,
  arrivalTime: string | null,
  departureTime: string | null,
): DayAnchor[] {
  return Array.from({ length: dayCount }, (_, i) => ({
    startPlaceId:
      i === 0
        ? airportPlaceId !== null && arrivalTime !== null
          ? airportPlaceId
          : null
        : (lodgingPlaceIds[i - 1] ?? null),
    endPlaceId:
      i === dayCount - 1 && departureAirportPlaceId !== null && departureTime !== null
        ? departureAirportPlaceId
        : null,
  }));
}

