import React, { useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/hooks/auth-context';
import {
  fetchProviders,
  loginWithEmail,
  loginWithGoogle,
  loginWithKakao,
  signupWithEmail,
  type AuthProviders,
} from '@/lib/api';
import { getGoogleIdToken, getKakaoAccessToken, SocialCancelled } from '@/lib/social-login';
import { useColors, type Colors } from '@/hooks/theme';

type Mode = 'home' | 'login' | 'signup';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD = 8;

export default function LoginScreen() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();

  const [mode, setMode] = useState<Mode>('home');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 서버에서 켜 둔 소셜 로그인(지금은 이메일만 쓰는 경우가 많다). 가져오지 못해도 이메일 로그인은 된다.
  const [providers, setProviders] = useState<AuthProviders>({ google: false, kakao: false });
  useEffect(() => {
    let alive = true;
    fetchProviders()
      .then((value) => {
        if (alive) setProviders(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const submit = async () => {
    if (busy) return;

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('이메일 형식을 확인해 주세요.');
      return;
    }
    if (mode === 'signup' && password.length < MIN_PASSWORD) {
      setError(`비밀번호는 ${MIN_PASSWORD}자 이상으로 입력해 주세요.`);
      return;
    }
    if (password.length === 0) {
      setError('비밀번호를 입력해 주세요.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result =
        mode === 'login'
          ? await loginWithEmail(trimmedEmail, password)
          : await signupWithEmail(trimmedEmail, password, name.trim() || null);
      // 성공하면 로그인 상태가 바뀌어 이 화면은 곧 사라진다.
      await signIn(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : '알 수 없는 오류');
      setBusy(false);
    }
  };

  const socialLogin = async (provider: 'google' | 'kakao') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        provider === 'google'
          ? await loginWithGoogle(await getGoogleIdToken())
          : await loginWithKakao(await getKakaoAccessToken());
      await signIn(result);
    } catch (e) {
      // 사용자가 창을 닫은 경우에는 오류를 보여 주지 않는다.
      if (!(e instanceof SocialCancelled)) {
        setError(e instanceof Error ? e.message : '알 수 없는 오류');
      }
      setBusy(false);
    }
  };

  const signup = mode === 'signup';

  if (mode === 'home') {
    return (
      <View style={[styles.home, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.logoArea}>
          <Text style={styles.logoMark}>TRAVEL</Text>
          <Text style={styles.logoMark}>PLANNER</Text>
          <View style={styles.logoBar} />
          <Text style={styles.logoSub}>나만의 여행 일정을 한 번에</Text>
        </View>

        <View style={styles.homeBottom}>
          {error && <Text style={[styles.error, styles.errorCenter]}>{error}</Text>}

          {providers.kakao && (
            <Pressable
              style={[styles.socialButton, styles.kakaoButton, busy && styles.submitBusy]}
              onPress={() => void socialLogin('kakao')}
              disabled={busy}
            >
              <View style={styles.socialIcon}>
                <Image
                  source={require('../../assets/images/kakao-login-light.png')}
                  style={styles.kakaoSymbol}
                />
              </View>
              <Text style={styles.kakaoText}>Login with Kakao</Text>
            </Pressable>
          )}
          {providers.google && (
            <Pressable
              style={[styles.socialButton, styles.googleButton, busy && styles.submitBusy]}
              onPress={() => void socialLogin('google')}
              disabled={busy}
            >
              <View style={[styles.socialIcon, styles.googleIcon]}>
                <Image
                  source={require('../../assets/images/google-g.png')}
                  style={styles.googleSymbol}
                />
              </View>
              <Text style={styles.googleText}>Sign in with Google</Text>
            </Pressable>
          )}
          {busy && <ActivityIndicator style={styles.homeSpinner} color={c.muted} />}

          <View style={styles.linkRow}>
            <Pressable onPress={() => switchMode('signup')} hitSlop={10} disabled={busy}>
              <Text style={styles.linkText}>회원가입</Text>
            </Pressable>
            <View style={styles.linkDivider} />
            <Pressable onPress={() => switchMode('login')} hitSlop={10} disabled={busy}>
              <Text style={styles.linkText}>이메일로 로그인</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={styles.back} onPress={() => switchMode('home')} hitSlop={10}>
          <Text style={styles.backText}>‹ 뒤로</Text>
        </Pressable>

        <Text style={styles.title}>{signup ? '이메일로 회원가입' : '이메일로 로그인'}</Text>
        <Text style={styles.subtitle}>
          {signup
            ? '이메일과 비밀번호만 있으면 바로 시작할 수 있어요.'
            : '가입한 이메일과 비밀번호를 입력해 주세요.'}
        </Text>

        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="이메일"
          placeholderTextColor={c.faint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          editable={!busy}
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder={signup ? `비밀번호 (${MIN_PASSWORD}자 이상)` : '비밀번호'}
          placeholderTextColor={c.faint}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={signup ? 'new-password' : 'current-password'}
          textContentType={signup ? 'newPassword' : 'password'}
          editable={!busy}
          onSubmitEditing={() => void submit()}
        />
        {signup && (
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="이름 (선택)"
            placeholderTextColor={c.faint}
            maxLength={50}
            editable={!busy}
            onSubmitEditing={() => void submit()}
          />
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.submit, busy && styles.submitBusy]}
          onPress={() => void submit()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.submitText}>{signup ? '가입하기' : '로그인'}</Text>
          )}
        </Pressable>

        <Pressable
          style={styles.switchLink}
          onPress={() => switchMode(signup ? 'login' : 'signup')}
          hitSlop={10}
        >
          <Text style={styles.linkText}>
            {signup ? '이미 계정이 있어요 · 로그인' : '계정이 없어요 · 회원가입'}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  flex: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 24 },

  home: { flex: 1, backgroundColor: c.bg, paddingHorizontal: 24 },
  logoArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logoMark: { fontSize: 38, fontWeight: '800', letterSpacing: 8, color: c.text, lineHeight: 46 },
  logoBar: { width: 36, height: 3, borderRadius: 2, backgroundColor: c.accent, marginTop: 16 },
  logoSub: { fontSize: 13, color: c.muted, marginTop: 14 },
  homeBottom: { width: '100%' },
  homeSpinner: { marginTop: 4 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    gap: 16,
  },
  linkDivider: { width: StyleSheet.hairlineWidth, height: 12, backgroundColor: c.muted },
  linkText: { fontSize: 13, color: c.muted },
  switchLink: { alignItems: 'center', marginTop: 22 },

  back: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 16 },
  backText: { fontSize: 16, color: c.text },
  title: { fontSize: 26, fontWeight: '800', color: c.text },
  subtitle: { fontSize: 14, color: c.muted, marginTop: 8, marginBottom: 28, lineHeight: 20 },
  input: {
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    fontSize: 16,
    color: c.text,
    marginBottom: 10,
  },
  error: { fontSize: 13, color: c.danger, marginBottom: 10, lineHeight: 19 },
  errorCenter: { textAlign: 'center' },
  submit: {
    height: 52,
    borderRadius: 12,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitBusy: { opacity: 0.7 },
  submitText: { color: 'white', fontSize: 16, fontWeight: '700' },

  socialButton: {
    height: 48,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  socialIcon: { position: 'absolute', left: 12, width: 32, alignItems: 'center' },
  kakaoButton: { backgroundColor: '#FEE500', borderRadius: 8 },
  kakaoSymbol: { width: 32, height: 32 },
  kakaoText: { fontSize: 16, fontWeight: '500', color: 'rgba(0,0,0,0.85)' },
  googleButton: { backgroundColor: '#F2F2F2', borderRadius: 4 },
  googleIcon: { left: 6, width: 36 },
  googleSymbol: { width: 36, height: 36 },
  googleText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#1F1F1F' },
});

