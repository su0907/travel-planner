import type { ScheduleStatus, ScheduleStop } from '@/lib/api';

/**
 * 화면에 보여 줄 장소 하나의 영업 확인 결과.
 * nextDay: 도착이 일차 날짜의 다음 날인지. weekdayIndex: 도착한 요일(0=월 ~ 6=일).
 */
export type StopView = ScheduleStop & { nextDay: boolean; weekdayIndex: number };

export const STATUS_COLORS: Record<ScheduleStatus, string> = {
  OPEN: '#16a34a',
  CLOSES_DURING_VISIT: '#b45309',
  CLOSED: '#dc2626',
  UNKNOWN: '#6b7280',
};

/** 일정이 바뀌어 오래된 결과가 된 표시의 색 */
export const STALE_COLOR = '#9ca3af';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// ---------- 날짜·시각 문자열 ----------

/** "2026-12-01" → 이 기기의 현지 시각 정오의 Date. (시간대 때문에 날짜가 하루 밀리지 않게 정오로 만든다.) */
export function parseDateString(text: string): Date {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

/** Date → "2026-12-01" (이 기기의 현지 날짜) */
export function toDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "09:30" → 오늘 날짜의 09:30 Date (시각 선택기에 넘기는 용도) */
export function parseTimeString(text: string): Date {
  const [h, m] = text.split(':').map(Number);
  const date = new Date();
  date.setHours(h, m, 0, 0);
  return date;
}

/** Date → "09:30" */
export function toTimeString(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 내일 날짜(yyyy-MM-dd). 날짜를 아직 정하지 않았을 때 달력의 처음 선택값으로 쓴다. */
export function tomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateString(d);
}

/** 날짜(yyyy-MM-dd)에 일수를 더한다. */
export function addDaysToDate(text: string, days: number): string {
  const d = parseDateString(text);
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

/** 두 날짜 사이의 일수(end - start). 같은 날이면 0. */
export function daysBetween(start: string, end: string): number {
  const ms = parseDateString(end).getTime() - parseDateString(start).getTime();
  return Math.round(ms / 86400000);
}

/** 서버가 보내는 "09:30:00" 같은 시각을 "09:30" 으로 줄인다. 없으면 null. */
export function trimTime(text: string | null | undefined): string | null {
  return text ? text.slice(0, 5) : null;
}

/** "2026-12-01" → "2026-12-01 (화)" */
export function withWeekday(text: string): string {
  return `${text} (${WEEKDAYS[parseDateString(text).getDay()]})`;
}

/** 도착 날짜의 요일 번호(0=월 ~ 6=일). weeklyHours 의 순서와 같다. */
export function weekdayIndexOf(text: string): number {
  return (parseDateString(text).getDay() + 6) % 7;
}

/** "12/1(화)" 처럼 짧은 날짜 */
function shortDate(text: string): string {
  const d = parseDateString(text);
  return `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`;
}

/** 일수 → "1박 2일". 하루면 "당일". */
export function nightsLabel(dayCount: number): string {
  return dayCount <= 1 ? '당일' : `${dayCount - 1}박 ${dayCount}일`;
}

/** 패널에 보여 줄 여행 설정 문구(두 줄까지). 기간을 정하지 않았으면 안내 문구. */
export function settingsLabel(
  startDate: string | null,
  dayCount: number,
  dayStartTime: string,
  arrivalTime: string | null,
  departureTime: string | null,
): string {
  if (startDate === null) return '여행 기간을 정해 주세요';
  const endDate = addDaysToDate(startDate, dayCount - 1);
  const period =
    dayCount <= 1
      ? `${shortDate(startDate)} ${nightsLabel(dayCount)}`
      : `${shortDate(startDate)} ~ ${shortDate(endDate)} · ${nightsLabel(dayCount)}`;
  const flights: string[] = [];
  if (arrivalTime) flights.push(`도착 ${arrivalTime}`);
  if (departureTime) flights.push(`출발 ${departureTime}`);
  const tail = flights.length > 0 ? flights.join(' · ') : `매일 ${dayStartTime} 시작`;
  return `${period}\n${tail}`;
}

// ---------- 영업 확인 결과 표시 ----------

/**
 * 장소 아래에 한 줄로 보여 줄 문구와 색. 예) "09:00 도착 · 영업 중 (08:30~19:00)"
 * 출발 시각 전에 끝나지 못하는 장소는 "출발 일정 초과" 안내가 앞에 붙고 빨갛게 보인다.
 * stale 이면(일정이 바뀐 뒤의 이전 결과) 회색으로 보여 준다.
 */
export function describeStop(stop: StopView, stale = false): { text: string; color: string } {
  const arrival = `${stop.nextDay ? '다음날 ' : ''}${stop.arrivalTime} 도착`;
  const hours = stop.hoursText ? ` (${stop.hoursText})` : '';

  let detail: string;
  switch (stop.status) {
    case 'OPEN':
      detail = `영업 중${hours}`;
      break;
    case 'CLOSES_DURING_VISIT':
      detail = `${stop.minutesUntilClose ?? 0}분 뒤 마감${hours}`;
      break;
    case 'CLOSED':
      detail = stop.hoursText ? `영업 안 함${hours}` : stop.message;
      break;
    default:
      detail = stop.message;
  }
  // 출발 시각 전에 끝나지 못하면 그 안내를 먼저 보여 주고 빨갛게 표시한다.
  if (stop.windowMessage) {
    return {
      text: `${arrival} · ${stop.windowMessage} · ${detail}`,
      color: stale ? STALE_COLOR : STATUS_COLORS.CLOSED,
    };
  }
  return {
    text: `${arrival} · ${detail}`,
    color: stale ? STALE_COLOR : STATUS_COLORS[stop.status],
  };
}