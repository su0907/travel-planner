import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { deleteTrip, listTrips, type TripSummary } from '@/lib/api';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect: (id: number) => void;
};

/** "2026-10-27T16:32:19.98" → "2026-10-27 16:32" */
function formatDate(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

export function TripListModal({ visible, onClose, onSelect }: Props) {
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTrips(await listTrips());
    } catch (e) {
      setError(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const confirmDelete = (trip: TripSummary) => {
    Alert.alert('일정 삭제', `"${trip.title}"을(를) 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTrip(trip.id);
            await load();
          } catch (e) {
            Alert.alert(
              '삭제하지 못했어요',
              e instanceof Error ? e.message : '알 수 없는 오류',
            );
          }
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>저장한 일정</Text>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>닫기</Text>
          </Pressable>
        </View>

        {loading && (
          <View style={styles.center}>
            <ActivityIndicator />
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        {!loading && !error && trips.length === 0 && (
          <Text style={styles.empty}>저장한 일정이 없습니다.</Text>
        )}

        <ScrollView>
          {trips.map((trip) => (
            <View key={trip.id} style={styles.row}>
              <Pressable style={styles.rowMain} onPress={() => onSelect(trip.id)}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {trip.title}
                </Text>
                <Text style={styles.muted}>
                  {trip.dayCount}일 · {trip.stopCount}곳 · {formatDate(trip.updatedAt)}
                </Text>
              </Pressable>
              <Pressable onPress={() => confirmDelete(trip)} hitSlop={8}>
                <Text style={styles.delete}>삭제</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'white', padding: 20 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '700' },
  close: { fontSize: 15, color: '#1d4ed8' },
  center: { paddingVertical: 24 },
  empty: { fontSize: 14, color: '#6b7280', paddingTop: 12 },
  error: { fontSize: 14, color: '#dc2626', paddingTop: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  rowMain: { flex: 1, paddingRight: 12 },
  rowTitle: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  muted: { fontSize: 12, color: '#6b7280' },
  delete: { fontSize: 14, color: '#dc2626' },
});