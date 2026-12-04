import { planChunks, worstMode } from '@/lib/overview';

export type Place = {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  /** 이 장소에서 머무는 시간(분). 정하지 않았으면 없음(기본 체류 시간을 쓴다). 일정에 담은 장소에만 쓴다. */
  dwellMinutes?: number;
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
  /** 공항. 정하지 않았으면 null. 조회에 실패하면 name 등이 null. */
  airportPlace?: TripPlace | null;
  /** 마지막 날 출발 공항. 없으면 도착 공항과 같다. */
  departureAirportPlace?: TripPlace | null;
  days: {
    dayNumber: number;
    /** 그날 밤 숙소. 정하지 않았으면 null. */
    lodgingPlace?: TripPlace | null;
    stops: { order: number; place: TripPlace; dwellMinutes?: number | null }[];
  }[];
};

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

/** 서버가 오류로 응답했을 때의 오류. status 로 로그인 만료(401) 등을 구분한다. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// 로그인 토큰은 인증 화면(auth-context)이 정하고, 모든 요청이 이 값을 헤더에 실어 보낸다.
let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

/** 토큰을 보냈는데 서버가 401(로그인 만료·무효)로 응답했을 때 부를 함수를 등록한다. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

/** 서버가 오래 답하지 않을 때 기다리는 시간(ms) */
const REQUEST_TIMEOUT_MS = 30000;

/** 서버가 설명을 보내 주지 않았을 때 상태 코드별로 보여 줄 문구 */
function defaultErrorMessage(status: number): string {
  if (status === 401) return '로그인이 필요해요. 다시 로그인해 주세요.';
  if (status === 403) return '이 작업을 할 권한이 없어요.';
  if (status === 404) return '요청한 정보를 찾을 수 없어요.';
  if (status === 429) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (status >= 500) return '서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
  return `요청을 처리하지 못했어요 (${status})`;
}

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const sentToken = authToken;
  if (sentToken !== null) headers.Authorization = `Bearer ${sentToken}`;

  // 서버에 닿지 못하거나 응답이 너무 늦으면, 알아보기 어려운 영어 오류 대신 안내 문구를 보여 준다.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('서버 응답이 너무 늦어요. 잠시 후 다시 시도해 주세요.');
    }
    throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
  } finally {
    clearTimeout(timer);
  }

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
    // 보낸 토큰이 지금도 현재 토큰일 때만 로그아웃시킨다(그 사이 새로 로그인했으면 건드리지 않는다).
    if (res.status === 401 && sentToken !== null && sentToken === authToken) {
      onUnauthorized?.();
    }
    throw new ApiError(res.status, data?.message ?? defaultErrorMessage(res.status));
  }
  return data as T;
}

// ===== 로그인 =====

export type AuthUser = { id: number; email: string | null; displayName: string };
export type AuthResult = { token: string; user: AuthUser };
/** 서버에서 켜져 있는 소셜 로그인. 이메일 로그인은 항상 켜져 있다. */
export type AuthProviders = { google: boolean; kakao: boolean };

export function fetchProviders(): Promise<AuthProviders> {
  return request<AuthProviders>('GET', '/api/auth/providers');
}

export function signupWithEmail(
  email: string,
  password: string,
  displayName: string | null,
): Promise<AuthResult> {
  return request<AuthResult>('POST', '/api/auth/signup', { email, password, displayName });
}

export function loginWithEmail(email: string, password: string): Promise<AuthResult> {
  return request<AuthResult>('POST', '/api/auth/login', { email, password });
}

export function loginWithGoogle(idToken: string): Promise<AuthResult> {
  return request<AuthResult>('POST', '/api/auth/google', { idToken });
}

export function loginWithKakao(accessToken: string): Promise<AuthResult> {
  return request<AuthResult>('POST', '/api/auth/kakao', { accessToken });
}

/** 저장해 둔 토큰이 아직 유효한지 확인하고 내 정보를 가져온다. */
export function fetchMe(): Promise<AuthUser> {
  return request<AuthUser>('GET', '/api/auth/me');
}

/** 내 계정과 저장한 여행을 모두 삭제한다(되돌릴 수 없다). 성공하면 서버가 204 로 응답한다. */
export function deleteAccount(): Promise<void> {
  return request<void>('DELETE', '/api/auth/me');
}

// ===== 장소 검색 =====

export async function searchPlaces(query: string): Promise<Place[]> {
  const data = await request<{ places: Place[] }>('POST', '/api/places/search', {
    query,
    maxResults: 10,
  });
  return data.places ?? [];
}

/** placeId 하나의 이름·주소·좌표를 서버(Places API)에서 가져온다. 지도에서 누른 장소의 주소를 채울 때 쓴다. */
export function fetchPlaceDetails(placeId: string): Promise<Place> {
  return request<Place>('GET', `/api/places/${encodeURIComponent(placeId)}`);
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

/** 한 일차의 구간들. legs[i] = day[i] → day[i+1]. */
export type DayLegs = {
  legs: Leg[];
  mode: RouteMode;
  /** 경로를 한 번에 구했을 때의 원본 결과(캐시에 쓴다). 여러 번 나눠 구했거나 구간이 없으면 null. */
  result: RouteResult | null;
};

/**
 * 한 일차의 장소를 순서대로 잇는 구간을 구한다. 전체 일정 보기에서 일차마다 따로 부른다.
 * 장소가 2곳 미만이면 구간이 없다.
 * 서버는 한 번에 최대 27곳까지만 계산하므로, 그보다 많으면 구간을 나눠(끝 장소 하나를 겹쳐서) 요청한다.
 */
export async function fetchDayLegs(day: Place[]): Promise<DayLegs> {
  if (day.length < 2) {
    return { legs: [], mode: 'DRIVE', result: null };
  }
  const results = await Promise.all(
    planChunks(day.length).map(([start, end]) => fetchRoute(day.slice(start, end + 1), false)),
  );
  return {
    legs: results.flatMap((r) => r.legs),
    mode: worstMode(results.map((r) => r.mode ?? 'DRIVE')),
    result: results.length === 1 ? results[0] : null,
  };
}

// ===== 일차 나누기 =====

/**
 * 장소들을 가까운 것끼리 dayCount 개의 일차로 나눈다(서버의 균형 K-means).
 * @returns 일차 순서대로 placeId 목록. 일차 안의 순서는 아직 정해지지 않은 상태.
 */
/** 일차 순서를 정할 때 기준이 되는 위치(위도·경도) */
export type SplitAnchor = { latitude: number; longitude: number };

/**
 * 장소들을 dayCount 개의 일차로 나눈다.
 * start: 여행의 시작 위치(도착 공항 등), end: 여행이 끝나는 위치(출발 공항 등). 있으면 첫날은 시작 쪽, 마지막 날은 끝 쪽에 가까운 묶음이 된다.
 */
export async function splitPlaces(
  places: Place[],
  dayCount: number,
  anchors: { start?: SplitAnchor | null; end?: SplitAnchor | null } = {},
): Promise<string[][]> {
  const data = await request<{ days: { dayNumber: number; placeIds: string[] }[] }>(
    'POST',
    '/api/cluster',
    {
      dayCount,
      lodging: anchors.start ?? null,
      endPoint: anchors.end ?? null,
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
  /** 마지막 날 출발 시각 전에 끝나지 못할 때의 짧은 안내. 예) "출발 일정 초과 (17:30 종료)". 문제가 없으면 null. */
  windowMessage: string | null;
};

export type ScheduleResult = {
  startDate: string;
  summary: {
    open: number;
    closesDuringVisit: number;
    closed: number;
    unknown: number;
    /** 마지막 날 출발 시각 전에 끝나지 못하는 장소 수 */
    overWindow: number;
  };
  days: {
    dayNumber: number;
    date: string;
    /** 그날 첫 장소에 도착하는 시각. 1일차에 공항 도착 시각을 넣었다면 도착 + 여유 시간이 반영된다. */
    windowStart: string;
    /** 그날 일정이 끝나야 하는 시각. 마지막 날에 출발 시각을 넣었을 때만 값이 있다. */
    windowEnd: string | null;
    /** 출발지(공항·숙소)에서 첫 장소까지 이동 시간(분). 출발지를 쓰지 않았으면 null. */
    startTravelMinutes: number | null;
    /** 마지막 장소에서 공항까지 이동 시간(분). 쓰지 않았으면 null. */
    endTravelMinutes: number | null;
    stops: ScheduleStop[];
  }[];
};

export type ScheduleRequest = {
  startDate: string;
  dayStartTime: string;
  /** 1일차 공항 도착 시각(HH:mm). 없으면 null */
  arrivalTime: string | null;
  /** 마지막 날 공항 출발 시각(HH:mm). 없으면 null */
  departureTime: string | null;
  /** 공항 도착 후 입국 수속·이동에 쓰는 여유 시간(분). 생략하면 서버 기본값(120) */
  arrivalBufferMinutes?: number;
  /** 공항 출발 전에 미리 도착해 있어야 하는 여유 시간(분). 생략하면 서버 기본값(180) */
  departureBufferMinutes?: number;
  defaultDwellMinutes: number;
  days: {
    dayNumber: number;
    stops: { placeId: string; dwellMinutes?: number }[];
    /** 그날 출발하는 곳(공항·숙소)의 placeId. 없으면 null */
    startPlaceId?: string | null;
    /** 그날 마지막으로 가야 하는 곳(공항)의 placeId. 없으면 null */
    endPlaceId?: string | null;
  }[];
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
  /** 도착 공항의 placeId. 정하지 않았으면 null. */
  airportPlaceId: string | null;
  /** 출발 공항의 placeId. null 이면 도착 공항과 같다. */
  departureAirportPlaceId: string | null;
};

/** 저장할 장소 하나. 체류 시간을 정하지 않았으면 null. */
export type SaveStop = { placeId: string; dwellMinutes: number | null };

/** 저장할 하루. lodgingPlaceId 는 그날 밤 숙소(정하지 않았으면 null). */
export type SaveDay = { stops: SaveStop[]; lodgingPlaceId: string | null };

/**
 * days[0] = 1일차. 일차 번호는 순서대로 1부터 매긴다.
 * pool 은 아직 일차에 배정하지 않은 장소로, 일차 번호 0 인 하루로 함께 저장한다(비어 있으면 보내지 않는다).
 */
function toSaveBody(title: string, days: SaveDay[], info: TripInfo, pool: SaveStop[]) {
  return {
    title,
    destination: info.destination,
    startDate: info.startDate,
    arrivalTime: info.arrivalTime,
    departureTime: info.departureTime,
    airportPlaceId: info.airportPlaceId,
    departureAirportPlaceId: info.departureAirportPlaceId,
    days: [
      ...(pool.length > 0
        ? [
            {
              dayNumber: 0,
              lodgingPlaceId: null,
              stops: pool.map((s) => ({ placeId: s.placeId, dwellMinutes: s.dwellMinutes })),
            },
          ]
        : []),
      ...days.map((day, index) => ({
        dayNumber: index + 1,
        lodgingPlaceId: day.lodgingPlaceId,
        stops: day.stops.map((s) => ({ placeId: s.placeId, dwellMinutes: s.dwellMinutes })),
      })),
    ],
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
  days: SaveDay[],
  info: TripInfo,
  pool: SaveStop[] = [],
): Promise<TripSummary> {
  return request<TripSummary>('POST', '/api/trips', toSaveBody(title, days, info, pool));
}

export function updateTrip(
  id: number,
  title: string,
  days: SaveDay[],
  info: TripInfo,
  pool: SaveStop[] = [],
): Promise<TripSummary> {
  return request<TripSummary>('PUT', `/api/trips/${id}`, toSaveBody(title, days, info, pool));
}

export function deleteTrip(id: number): Promise<void> {
  return request<void>('DELETE', `/api/trips/${id}`);
}
