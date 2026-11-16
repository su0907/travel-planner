import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  ApiError,
  fetchMe,
  setAuthToken,
  setUnauthorizedHandler,
  type AuthResult,
  type AuthUser,
} from '@/lib/api';
import { clearToken, loadToken, saveToken } from '@/lib/auth-storage';
import { socialSignOut } from '@/lib/social-login';

/**
 * loading   : 저장된 토큰을 확인하는 중(앱을 막 켰을 때)
 * signedOut : 로그인 필요
 * signedIn  : 로그인됨
 * error     : 서버에 연결하지 못해 확인하지 못함(토큰은 그대로 두고 다시 시도하게 한다)
 */
export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'error';

type AuthValue = {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  signIn: (result: AuthResult) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/** 로그인 상태를 모든 화면이 함께 쓰도록 앱 맨 위에서 한 번만 만든다. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setError(null);
    setStatus('signedOut');
    await Promise.all([clearToken(), socialSignOut()]);
  }, []);

  const signIn = useCallback(async (result: AuthResult) => {
    setAuthToken(result.token);
    setUser(result.user);
    setError(null);
    setStatus('signedIn');
    await saveToken(result.token);
  }, []);

  // 앱을 켤 때: 저장된 토큰이 있으면 아직 유효한지 서버에 물어본다.
  const bootstrap = useCallback(async () => {
    setStatus('loading');
    setError(null);

    const token = await loadToken();
    if (token === null) {
      setStatus('signedOut');
      return;
    }

    setAuthToken(token);
    try {
      setUser(await fetchMe());
      setStatus('signedIn');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setAuthToken(null);
        await clearToken();
        setStatus('signedOut');
      } else {
        setError(errorMessage(e));
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // 어느 화면에서든 서버가 로그인 만료(401)라고 하면 로그아웃 처리한다.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void signOut();
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const retry = useCallback(() => {
    void bootstrap();
  }, [bootstrap]);

  const value = useMemo<AuthValue>(
    () => ({ status, user, error, signIn, signOut, retry }),
    [status, user, error, signIn, signOut, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error('AuthProvider 안에서만 쓸 수 있어요.');
  }
  return value;
}
