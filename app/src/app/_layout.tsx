import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ACCENT, MUTED, TEXT } from '@/constants/palette';
import { AuthProvider, useAuth } from '@/hooks/auth-context';
import { TripProvider, useTrip } from '@/hooks/trip-context';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ThemeProvider value={DefaultTheme}>
      <AnimatedSplashOverlay />
      <AuthProvider>
        <TripProvider>
          <RootStack />
        </TripProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

/** 로그인 상태에 따라 보여 줄 화면을 정한다. 로그인 전에는 로그인 화면만 접근할 수 있다. */
function RootStack() {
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

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'white',
    paddingHorizontal: 32,
  },
  errorTitle: { fontSize: 18, fontWeight: '700', color: TEXT, marginBottom: 8 },
  errorText: { fontSize: 13, color: MUTED, textAlign: 'center', lineHeight: 19 },
  retry: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: ACCENT,
  },
  retryText: { color: 'white', fontSize: 15, fontWeight: '700' },
});
