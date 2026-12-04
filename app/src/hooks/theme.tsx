import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance } from 'react-native';

import { DARK, LIGHT, type Colors } from '@/constants/palette';

export type { Colors } from '@/constants/palette';

/** 사용자가 고르는 화면 모드. 시스템 설정을 따르지 않고 라이트/다크 중 하나로 정한다. */
export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'theme_mode';

type ThemeContextValue = {
  mode: ThemeMode;
  colors: Colors;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  colors: LIGHT,
  setMode: () => {},
});

/**
 * 화면 모드를 들고 있다가 앱 전체에 알려 준다. 기본은 라이트이고, 고른 값은 기기에 저장한다.
 * Appearance.setColorScheme 으로 알림창·키보드·액션 시트 같은 시스템 화면도 같은 모드로 맞춘다.
 */
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('light');

  // 저장해 둔 모드 불러오기(실패하면 라이트 그대로)
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((value) => {
        if (alive && (value === 'light' || value === 'dark')) setModeState(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 시스템 화면도 같은 모드로
  useEffect(() => {
    Appearance.setColorScheme(mode);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    SecureStore.setItemAsync(STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, colors: mode === 'dark' ? DARK : LIGHT, setMode }),
    [mode, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** 지금 화면 모드와 바꾸는 함수 */
export function useThemeMode() {
  const { mode, setMode } = useContext(ThemeContext);
  return { mode, setMode };
}

/** 지금 모드의 색 팔레트 */
export function useColors(): Colors {
  return useContext(ThemeContext).colors;
}
