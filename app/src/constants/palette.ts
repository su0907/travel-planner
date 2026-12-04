/**
 * 앱 색 팔레트. 라이트와 다크 두 벌이다. 화면에서는 useColors() 로 지금 모드의 색을 받아 쓴다.
 * 지도 위 경로·핀의 일차별 색, 카카오·구글 로그인 버튼 색처럼 모드와 상관없이 고정해야 하는 색은 여기에 두지 않는다.
 */
export type Colors = {
  /** 화면 배경 */
  bg: string;
  /** 카드·입력칸 등 배경보다 한 단계 도드라진 면 */
  surface: string;
  surface2: string;
  /** 본문 글자 / 조금 약한 본문 / 보조 글자 / 힌트·비활성 글자 */
  text: string;
  text2: string;
  muted: string;
  faint: string;
  /** 구분선 / 조금 더 진한 테두리 */
  border: string;
  line: string;
  /** 강조색(버튼 배경·링크). 이 위의 글자는 흰색이다. */
  accent: string;
  accentSoft: string;
  accentLine: string;
  accentText: string;
  danger: string;
  dangerLine: string;
  warn: string;
  warnBg: string;
  warnText: string;
  success: string;
  successBg: string;
  successText: string;
  successFill: string;
  /** 지도 위에 얹는 반투명 배경 */
  overlay: string;
};

export const LIGHT: Colors = {
  bg: '#ffffff',
  surface: '#f3f4f6',
  surface2: '#f9fafb',
  text: '#111827',
  text2: '#374151',
  muted: '#6b7280',
  faint: '#9ca3af',
  border: '#e5e7eb',
  line: '#d1d5db',
  accent: '#1d4ed8',
  accentSoft: '#eff6ff',
  accentLine: '#bfdbfe',
  accentText: '#1e3a8a',
  danger: '#dc2626',
  dangerLine: '#fecaca',
  warn: '#b45309',
  warnBg: '#fffbeb',
  warnText: '#92400e',
  success: '#16a34a',
  successBg: '#ecfdf5',
  successText: '#065f46',
  successFill: '#059669',
  overlay: 'rgba(255,255,255,0.92)',
};

export const DARK: Colors = {
  bg: '#0f1115',
  surface: '#1b1f27',
  surface2: '#15181f',
  text: '#f3f4f6',
  text2: '#d1d5db',
  muted: '#9ca3af',
  faint: '#6b7280',
  border: '#2a303b',
  line: '#3a4150',
  accent: '#3b82f6',
  accentSoft: '#17233f',
  accentLine: '#1e3a8a',
  accentText: '#bfdbfe',
  danger: '#f87171',
  dangerLine: '#7f1d1d',
  warn: '#fbbf24',
  warnBg: '#33290f',
  warnText: '#fcd34d',
  success: '#4ade80',
  successBg: '#0f2a20',
  successText: '#6ee7b7',
  successFill: '#059669',
  overlay: 'rgba(15,17,21,0.92)',
};

// 아직 모드를 따르지 않는 파일을 위해 남겨 둔 라이트 값. 새 코드에서는 useColors() 를 쓴다.
export const ACCENT = LIGHT.accent;
export const TEXT = LIGHT.text;
export const MUTED = LIGHT.muted;
export const BORDER = LIGHT.border;
export const SURFACE = LIGHT.surface;
