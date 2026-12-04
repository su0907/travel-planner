import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { DialogHost } from '@/components/dialog-host';
import { AuthProvider, useAuth } from '@/hooks/auth-context';
import { TripProvider, useTrip } from '@/hooks/trip-context';
import { AppThemeProvider, useColors, useThemeMode, type Colors } from '@/hooks/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <ThemedNavigation />
    </AppThemeProvider>
  );
}

/** 라이트/다크 선택에 맞춰 화면 전환 배경·글자색을 정하고, 앱의 나머지를 감싼다. */
function ThemedNavigation() {
  const { mode } = useThemeMode();
  const c = useColors();
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: c.bg,
      card: c.bg,
      text: c.text,
      border: c.border,
      primary: c.accent,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      <AnimatedSplashOverlay />
      <AuthProvider>
        <TripProvider>
          <RootStack />
          <DialogHost />
        </TripProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

/** 로그인 상태에 따라 보여 줄 화면을 정한다. 로그인 전에는 로그인 화면만 접근할 수 있다. */
function RootStack() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { status, error, retry } = useAuth();
  const { clearAll } = useTrip();
  const signedIn = status === 'signedIn';

  // 로그아웃하면 화면에 남아 있던 일정을 비운다(다음에 로그인하는 사람에게 보이지 않게).
  useEffect(() => {
    if (status === 'signedOut') clearAll();
  }, [status, clearAll]);

  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>서버에 연결하지 못했어요</Text>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retry} onPress={retry}>
          <Text style={styles.retryText}>다시 시도</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="new-trip" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trip/edit" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.bg,
    paddingHorizontal: 32,
  },
  errorTitle: { fontSize: 18, fontWeight: '700', color: c.text, marginBottom: 8 },
  errorText: { fontSize: 13, color: c.muted, textAlign: 'center', lineHeight: 19 },
  retry: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: c.accent,
  },
  retryText: { color: 'white', fontSize: 15, fontWeight: '700' },
});

