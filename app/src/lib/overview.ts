import type { Leg, Place, RouteMode } from '@/lib/api';
import type { Days } from '@/lib/days';

/** 서버가 경로 한 번에 계산해 주는 최대 장소 수: 출발 1 + 경유 최대 25 + 도착 1 */
export const MAX_ROUTE_PLACES = 27;

/** 일차별 색. 일차가 많으면 처음부터 다시 쓴다. */
export const DAY_COLORS = [
  '#1d4ed8',
  '#16a34a',
  '#ea580c',
  '#9333ea',
  '#db2777',
  '#0891b2',
  '#ca8a04',
  '#475569',
];

/** 일차 사이(전날 마지막 장소 → 다음 날 첫 장소) 이동 구간의 색 */
export const CONNECTOR_COLOR = '#111827';

export function dayColor(dayIndex: number): string {
  const n = DAY_COLORS.length;
  return DAY_COLORS[((dayIndex % n) + n) % n];
}

/** 한 일차 안의 구간 모음 */
export type DaySummary = {
  dayIndex: number;
  places: Place[];
  /** legs[i] = places[i] → places[i+1] */
  legs: Leg[];
  distanceMeters: number;
  durationSeconds: number;
};

/** 일차 사이 이동 구간 */
export type Connector = {
  fromDay: number;
  toDay: number;
  from: Place;
  to: Place;
  leg: Leg;
};

/** 모든 일차를 이어서 계산한 전체 일정의 경로 */
export type OverviewData = {
  /** 이 결과가 계산된 일정 구성(overviewKey). 지금 일정과 다르면 오래된 결과다. */
  key: string;
  mode: RouteMode;
  days: DaySummary[];
  connectors: Connector[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
};

/** 일차별 장소 구성이 같으면 같은 값. 계산한 전체 경로를 다시 쓰기 위한 키. */
export function overviewKey(days: Days): string {
  return days.map((day) => day.map((p) => p.placeId).join('|')).join('#');
}

const MODE_RANK: Record<RouteMode, number> = { DRIVE: 0, WALK: 1, ESTIMATED: 2 };

/** 여러 경로의 방식 중 가장 "대체"에 가까운 것(예상 > 도보 > 자동차). */
export function worstMode(modes: RouteMode[]): RouteMode {
  return modes.reduce<RouteMode>(
    (worst, mode) => (MODE_RANK[mode] > MODE_RANK[worst] ? mode : worst),
    'DRIVE',
  );
}

/**
 * 장소 count 개를 서버 한도(MAX_ROUTE_PLACES)에 맞게 나눈 구간들. [시작, 끝] 모두 포함하는 인덱스.
 * 구간은 끝 장소 하나를 겹치게 이어서, 구간 사이 이동도 빠짐없이 계산된다.
 */
export function planChunks(count: number): [number, number][] {
  const chunks: [number, number][] = [];
  let start = 0;
  while (start < count - 1) {
    const end = Math.min(start + MAX_ROUTE_PLACES - 1, count - 1);
    chunks.push([start, end]);
    start = end;
  }
  return chunks;
}

/**
 * 모든 일차를 이어 붙인 장소 순서의 구간(legs)을 일차별 구간과 일차 사이 이동 구간으로 나눈다.
 * legs[i] 는 (이어 붙인 순서의) i번째 장소 → i+1번째 장소 구간이다.
 */
export function buildOverview(days: Days, legs: Leg[], mode: RouteMode): OverviewData {
  const sequence: Place[] = [];
  const dayOf: number[] = [];
  days.forEach((day, dayIndex) => {
    for (const place of day) {
      sequence.push(place);
      dayOf.push(dayIndex);
    }
  });

  if (legs.length !== Math.max(0, sequence.length - 1)) {
    throw new Error('전체 경로의 구간 수가 장소 수와 맞지 않습니다.');
  }

  const summaries: DaySummary[] = days.map((places, dayIndex) => ({
    dayIndex,
    places,
    legs: [],
    distanceMeters: 0,
    durationSeconds: 0,
  }));
  const connectors: Connector[] = [];
  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;

  legs.forEach((leg, i) => {
    totalDistanceMeters += leg.distanceMeters;
    totalDurationSeconds += leg.durationSeconds;

    const fromDay = dayOf[i];
    const toDay = dayOf[i + 1];
    if (fromDay === toDay) {
      const summary = summaries[fromDay];
      summary.legs.push(leg);
      summary.distanceMeters += leg.distanceMeters;
      summary.durationSeconds += leg.durationSeconds;
    } else {
      connectors.push({ fromDay, toDay, from: sequence[i], to: sequence[i + 1], leg });
    }
  });

  return {
    key: overviewKey(days),
    mode,
    days: summaries,
    connectors,
    totalDistanceMeters,
    totalDurationSeconds,
  };
}