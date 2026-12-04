import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Place } from '@/lib/api';
import { useColors, type Colors } from '@/hooks/theme';

type Props = {
  place: Place;
  /** 주소를 가져오는 중인지 */
  loading: boolean;
  /** 화면 아래에서 띄울 거리(하단 패널 위에 놓는다) */
  bottom: number;
  /** 추가 버튼 글자(예: "2일차에 추가"). */
  addLabel: string;
  /** 이미 일정에 담겨 있으면 그 위치 안내(예: "2일차에 담음"), 아니면 null */
  addedLabel: string | null;
  onAdd: () => void;
  onClose: () => void;
};

/** 지도에서 누른 장소(또는 검색 결과)의 이름·주소를 보여 주고 바로 일정에 담게 하는 카드. */
export function PlaceInfoCard({ place, loading, bottom, addLabel, addedLabel, onAdd, onClose }: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const added = addedLabel !== null;

  return (
    <View style={[styles.card, { bottom }]}>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={2}>
          {place.name}
        </Text>
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" />
            <Text style={styles.address}>주소 확인 중…</Text>
          </View>
        ) : place.address ? (
          <Text style={styles.address} numberOfLines={2}>
            {place.address}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Pressable
          style={[styles.addButton, added && styles.addButtonDone]}
          onPress={onAdd}
          disabled={added}
        >
          <Text style={[styles.addText, added && styles.addTextDone]}>
            {added ? addedLabel : addLabel}
          </Text>
        </Pressable>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={styles.close}>닫기</Text>
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: c.bg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 10,
  },
  text: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: c.text },
  address: { fontSize: 12, color: c.muted, marginTop: 3 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  actions: { alignItems: 'center', gap: 8 },
  addButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: c.accent,
  },
  addButtonDone: { backgroundColor: c.border },
  addText: { color: 'white', fontSize: 13, fontWeight: '700' },
  addTextDone: { color: c.muted },
  close: { fontSize: 12, color: c.muted },
});

