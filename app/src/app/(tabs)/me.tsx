import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BORDER, MUTED, SURFACE, TEXT } from '@/constants/palette';
import { useAuth } from '@/hooks/auth-context';

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();

  const confirmSignOut = () => {
    Alert.alert('로그아웃할까요?', '저장한 여행은 계정에 그대로 남아 있어요. 저장하지 않은 일정은 사라져요.', [
      { text: '취소', style: 'cancel' },
      { text: '로그아웃', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.title}>마이</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{user?.displayName ?? '로그인됨'}</Text>
        <Text style={styles.cardText}>{user?.email ?? '이메일 없이 가입한 계정이에요.'}</Text>
        <Pressable style={styles.logout} onPress={confirmSignOut}>
          <Text style={styles.logoutText}>로그아웃</Text>
        </Pressable>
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
  logout: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  logoutText: { fontSize: 13, fontWeight: '700', color: '#dc2626' },
});