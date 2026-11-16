import * as SecureStore from 'expo-secure-store';

// 로그인 토큰은 기기의 보안 저장소(iOS 키체인)에만 둔다. 일반 저장소나 로그에는 남기지 않는다.
const KEY = 'auth_token';

export async function loadToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function saveToken(token: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, token);
  } catch {
    // 저장하지 못해도 이번 실행 동안은 로그인된 채로 쓸 수 있다(다음 실행 때 다시 로그인).
  }
}

export async function clearToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // 지울 것이 없거나 지우지 못해도 로그아웃 자체는 진행한다.
  }
}
