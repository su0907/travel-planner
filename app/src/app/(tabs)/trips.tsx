import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOpenTrip } from '@/hooks/trip-context';
import { usePushOnce } from '@/hooks/use-push-once';
import { deleteTrip, listTrips, type TripSummary } from '@/lib/api';
import { nightsLabel } from '@/lib/schedule';
import { useColors, type Colors } from '@/hooks/theme';

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/** "2026-11-10T06:20:11" → "2026.11.10 수정" */
function updatedLabel(updatedAt: string): string {
  return `${updatedAt.slice(0, 10).replace(/-/g, '.')} 수정`;
}

export default function TripsScreen() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const push = usePushOnce();
  const openTrip = useOpenTrip();

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await listTrips();
      setTrips([...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  // 탭이 보일 때마다 새로 불러온다(편집 화면에서 저장하고 돌아오면 바로 반영된다).
  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const confirmDelete = (trip: TripSummary) => {
    Alert.alert('여행을 삭제할까요?', `"${trip.title}"이(가) 사라지고 되돌릴 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTrip(trip.id);
            setTrips((prev) => prev.filter((t) => t.id !== trip.id));
          } catch (e) {
            Alert.alert('삭제하지 못했어요', errorMessage(e));
          }
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.title}>내 여행</Text>

      {loading && trips.length === 0 ? (
        <ActivityIndicator style={styles.center} />
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                {error ?? '아직 저장한 여행이 없어요.'}
              </Text>
              {error === null && (
                <Pressable style={styles.emptyButton} onPress={() => push('/new-trip')}>
                  <Text style={styles.emptyButtonText}>새 여행 만들기</Text>
                </Pressable>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => void openTrip(item.id)}>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.cardMeta}>
                  {nightsLabel(item.dayCount)} · {item.stopCount}곳
                </Text>
                <Text style={styles.cardDate}>{updatedLabel(item.updatedAt)}</Text>
              </View>
              <Pressable onPress={() => confirmDelete(item)} hitSlop={10}>
                <Text style={styles.delete}>삭제</Text>
              </Pressable>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: '800', color: c.text, marginBottom: 12 },
  center: { marginTop: 40 },
  list: { paddingBottom: 40, gap: 10, flexGrow: 1 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  cardText: { flex: 1, paddingRight: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: c.text },
  cardMeta: { fontSize: 14, color: c.text, marginTop: 4 },
  cardDate: { fontSize: 12, color: c.muted, marginTop: 2 },
  delete: { fontSize: 13, fontWeight: '600', color: c.danger },
  empty: { alignItems: 'center', paddingTop: 60 },
  emptyText: { fontSize: 14, color: c.muted, textAlign: 'center' },
  emptyButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: c.accent,
  },
  emptyButtonText: { color: 'white', fontSize: 15, fontWeight: '700' },
});
