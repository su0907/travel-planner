import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOpenTrip } from '@/hooks/trip-context';
import { usePushOnce } from '@/hooks/use-push-once';
import { listTrips, type TripSummary } from '@/lib/api';
import { CITIES } from '@/lib/cities';
import { nightsLabel } from '@/lib/schedule';
import { useColors, type Colors } from '@/hooks/theme';

export default function HomeScreen() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const push = usePushOnce();
  const openTrip = useOpenTrip();
  const [recent, setRecent] = useState<TripSummary | null>(null);

  // 홈이 다시 보일 때마다 가장 최근에 고친 여행을 가져온다. 서버가 꺼져 있어도 홈은 보이게 한다.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      listTrips()
        .then((list) => {
          if (!alive) return;
          const sorted = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setRecent(sorted[0] ?? null);
        })
        .catch(() => {
          if (alive) setRecent(null);
        });
      return () => {
        alive = false;
      };
    }, []),
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 24 }]}
    >
      <Text style={styles.title}>어디로 떠나볼까요?</Text>
      <Text style={styles.subtitle}>
        영업시간과 이동 시간까지 맞춰서 하루 일정을 짜 드려요.
      </Text>

      <Pressable style={styles.primary} onPress={() => push('/new-trip')}>
        <Text style={styles.primaryText}>+ 새 여행 만들기</Text>
      </Pressable>

      <Text style={styles.section}>인기 여행지</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cities}
      >
        {CITIES.map((city) => (
          <Pressable
            key={city.name}
            style={styles.city}
            onPress={() => push({ pathname: '/new-trip', params: { city: city.name } })}
          >
            <Image source={city.image} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={styles.cityShade} />
            <View style={styles.cityLabel}>
              <Text style={styles.cityName}>{city.name}</Text>
              <Text style={styles.cityCountry}>{city.country}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>

      {recent !== null && (
        <>
          <Text style={styles.section}>최근 여행</Text>
          <Pressable style={styles.recent} onPress={() => void openTrip(recent.id)}>
            <View style={styles.recentText}>
              <Text style={styles.recentTitle} numberOfLines={1}>
                {recent.title}
              </Text>
              <Text style={styles.recentMeta}>
                {nightsLabel(recent.dayCount)} · {recent.stopCount}곳
              </Text>
            </View>
            <Text style={styles.recentGo}>이어서 편집</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '800', color: c.text },
  subtitle: { fontSize: 14, color: c.muted, marginTop: 6, lineHeight: 20 },
  primary: {
    marginTop: 20,
    paddingVertical: 16,
    borderRadius: 14,
    backgroundColor: c.accent,
    alignItems: 'center',
  },
  primaryText: { color: 'white', fontSize: 17, fontWeight: '700' },
  section: { marginTop: 28, marginBottom: 12, fontSize: 18, fontWeight: '700', color: c.text },
  cities: { gap: 12, paddingRight: 20 },
  city: {
    width: 140,
    height: 190,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: c.surface,
    justifyContent: 'flex-end',
  },
  // 사진 위에 깔아서 아래쪽 글자가 잘 읽히게 한다.
  cityShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 90,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  cityLabel: { padding: 12 },
  cityName: { color: 'white', fontSize: 20, fontWeight: '800' },
  cityCountry: { color: 'rgba(255,255,255,0.9)', fontSize: 13, marginTop: 2 },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  recentText: { flex: 1, paddingRight: 8 },
  recentTitle: { fontSize: 16, fontWeight: '700', color: c.text },
  recentMeta: { fontSize: 13, color: c.muted, marginTop: 3 },
  recentGo: { fontSize: 13, fontWeight: '700', color: c.accent },
});
