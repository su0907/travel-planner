import type { Days } from '@/lib/days';

/** 하루에 활동할 수 있는 시간의 기본 한도(분). 머무는 시간과 이동 시간을 합친 값이다. */
export const DAY_BUDGET_MINUTES = 9 * 60;
/** 하루 일정이 늦어도 이 시각(분)에는 끝난다고 본다(21:00). */
const DAY_END_MINUTES = 21 * 60;
/** 장소 하나당 이동 시간을 이만큼으로 가정한다(분). 정확한 계산이 아니라 어림값이다. */
const TRAVEL_PER_PLACE_MINUTES = 20;
/** 머무는 시간을 정하지 않은 장소의 기본값(분). use-schedule-check 의 DEFAULT_DWELL_MINUTES 와 같은 값이다. */
const DEFAULT_STOP_DWELL_MINUTES = 60;
/** 이 정도(분) 이내의 초과는 안내하지 않는다. */
const TOLERANCE_MINUTES = 15;

export type LoadSettings = {
  dayStartTime: string;
  arrivalTime: string | null;
  departureTime: string | null;
  arrivalBufferMinutes: number;
  departureBufferMinutes: number;
};

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number.parseInt(part, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function hhmm(value: string): string {
  return value.slice(0, 5);
}

function formatSpan(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

/**
 * dayIndex(0부터) 일차에 쓸 수 있는 시간(분).
 * 기본은 하루 한도(9시간)이고, 첫날은 공항 도착 시각 + 여유 시간 뒤부터, 마지막 날은 출발 시각 - 여유 시간까지만 쓸 수 있다.
 */
export function availableMinutes(dayIndex: number, dayCount: number, s: LoadSettings): number {
  const startMin =
    dayIndex === 0 && s.arrivalTime !== null
      ? Math.max(toMinutes(s.dayStartTime), toMinutes(s.arrivalTime) + s.arrivalBufferMinutes)
      : toMinutes(s.dayStartTime);
  const endMin =
    dayIndex === dayCount - 1 && s.departureTime !== null
      ? toMinutes(s.departureTime) - s.departureBufferMinutes
      : DAY_END_MINUTES;
  return Math.max(0, Math.min(DAY_BUDGET_MINUTES, endMin - startMin));
}

/** 한 일차에 필요한 시간의 어림값(분): 머무는 시간 + 장소당 이동 시간. */
export function usedMinutes(day: Days[number]): number {
  return day.reduce(
    (sum, p) => sum + (p.dwellMinutes ?? DEFAULT_STOP_DWELL_MINUTES) + TRAVEL_PER_PLACE_MINUTES,
    0,
  );
}

/**
 * 자동 배분 결과에 붙일 안내 문구. 일차를 바꾸지는 않고 알려 주기만 한다.
 * - 첫날·마지막 날이 공항 시각 때문에 짧을 때
 * - 어떤 일차의 장소가 쓸 수 있는 시간보다 많을 때
 */
export function buildLoadNotes(days: Days, s: LoadSettings): string[] {
  const notes: string[] = [];
  if (days.length < 2) return notes;
  const last = days.length - 1;

  const first = availableMinutes(0, days.length, s);
  if (s.arrivalTime !== null && first < DAY_BUDGET_MINUTES - 30) {
    notes.push(
      `1일차는 도착 시각(${hhmm(s.arrivalTime)})과 여유 시간 때문에 약 ${formatSpan(first)}만 쓸 수 있어요.`,
    );
  }
  const lastAvail = availableMinutes(last, days.length, s);
  if (s.departureTime !== null && lastAvail < DAY_BUDGET_MINUTES - 30) {
    notes.push(
      `${days.length}일차는 출발 시각(${hhmm(s.departureTime)})과 여유 시간 때문에 약 ${formatSpan(lastAvail)}만 쓸 수 있어요.`,
    );
  }

  const over: string[] = [];
  days.forEach((day, index) => {
    const used = usedMinutes(day);
    const avail = availableMinutes(index, days.length, s);
    if (day.length > 0 && used > avail + TOLERANCE_MINUTES) {
      over.push(
        `${index + 1}일차는 장소가 많아 하루에 다 보기 어려울 수 있어요 (예상 ${formatSpan(used)} / 가능 ${formatSpan(avail)}).`,
      );
    }
  });
  notes.push(...over.slice(0, 3));
  if (over.length > 3) notes.push(`그 밖에 ${over.length - 3}개 일차도 시간이 빠듯해요.`);
  if (over.length > 0) {
    notes.push('장소를 다른 일차로 옮기거나 일차를 늘려 보세요. 예상 시간은 이동을 장소당 20분으로 가정한 어림값이에요.');
  }
  return notes;
}
