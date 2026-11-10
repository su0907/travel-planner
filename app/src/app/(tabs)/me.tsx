import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BORDER, MUTED, SURFACE, TEXT } from '@/constants/palette';

export default function MeScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.title}>마이</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>로그인</Text>
        <Text style={styles.cardText}>
          로그인 기능은 준비 중이에요. 로그인하면 내 여행을 여러 기기에서 이어서 볼 수 있어요.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI 여행 일정 플래너</Text>
        <Text style={styles.cardText}>버전 1.0.0</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'white', paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: '800', color: TEXT, marginBottom: 16 },
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER,
    marginBottom: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: TEXT },
  cardText: { fontSize: 13, color: MUTED, marginTop: 4, lineHeight: 19 },
});