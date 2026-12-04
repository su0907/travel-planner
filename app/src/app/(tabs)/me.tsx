import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/hooks/auth-context';
import { API_URL, deleteAccount } from '@/lib/api';
import { useColors, useThemeMode, type Colors, type ThemeMode } from '@/hooks/theme';

/** 개인정보 처리방침은 서버가 정적 페이지로 함께 제공한다. */
const PRIVACY_URL = `${API_URL}/privacy.html`;

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
];

export default function MeScreen() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { mode, setMode } = useThemeMode();
  const [deleting, setDeleting] = useState(false);

  const confirmSignOut = () => {
    Alert.alert('로그아웃할까요?', '저장한 여행은 계정에 그대로 남아 있어요. 저장하지 않은 일정은 사라져요.', [
      { text: '취소', style: 'cancel' },
      { text: '로그아웃', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const runDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      // 서버에서 지워졌으니 이 폰의 로그인 정보도 지우고 로그인 화면으로 돌아간다.
      await signOut();
    } catch (e) {
      setDeleting(false);
      Alert.alert('계정을 삭제하지 못했어요', errorMessage(e));
    }
  };

  // 되돌릴 수 없는 작업이라 두 번 확인한다.
  const confirmDelete = () => {
    Alert.alert(
      '계정을 삭제할까요?',
      '계정 정보와 저장한 모든 여행이 서버에서 영구적으로 삭제되고, 되돌릴 수 없어요.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '계속',
          style: 'destructive',
          onPress: () =>
            Alert.alert('정말 삭제할까요?', '삭제하면 같은 계정으로 다시 로그인해도 여행 기록은 돌아오지 않아요.', [
              { text: '취소', style: 'cancel' },
              { text: '영구 삭제', style: 'destructive', onPress: () => void runDelete() },
            ]),
        },
      ],
    );
  };

  const openPrivacy = () => {
    Linking.openURL(PRIVACY_URL).catch(() => {
      Alert.alert('열지 못했어요', '잠시 후 다시 시도해 주세요.');
    });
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
        <Text style={styles.cardTitle}>화면 모드</Text>
        <View style={styles.modeRow}>
          {MODES.map((option) => {
            const selected = mode === option.value;
            return (
              <Pressable
                key={option.value}
                style={[styles.modeButton, selected && styles.modeButtonOn]}
                onPress={() => setMode(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.modeText, selected && styles.modeTextOn]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI 여행 일정 플래너</Text>
        <Text style={styles.cardText}>버전 1.0.0</Text>
        <Pressable onPress={openPrivacy} hitSlop={8} accessibilityRole="link">
          <Text style={styles.link}>개인정보 처리방침</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>계정 관리</Text>
        <Text style={styles.cardText}>계정을 삭제하면 저장한 여행도 모두 사라져요.</Text>
        <Pressable
          style={[styles.logout, deleting && styles.disabled]}
          onPress={confirmDelete}
          disabled={deleting}
          accessibilityRole="button"
        >
          {deleting ? (
            <ActivityIndicator size="small" color={c.danger} />
          ) : (
            <Text style={styles.logoutText}>계정 삭제</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: '800', color: c.text, marginBottom: 16 },
  card: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    marginBottom: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: c.text },
  cardText: { fontSize: 13, color: c.muted, marginTop: 4, lineHeight: 19 },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  modeButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.bg,
  },
  modeButtonOn: { backgroundColor: c.accent, borderColor: c.accent },
  modeText: { fontSize: 14, fontWeight: '600', color: c.text2 },
  modeTextOn: { color: 'white' },
  logout: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.dangerLine,
  },
  logoutText: { fontSize: 13, fontWeight: '700', color: c.danger },
  disabled: { opacity: 0.6 },
  link: { fontSize: 13, fontWeight: '600', color: c.accent, marginTop: 10 },
});
