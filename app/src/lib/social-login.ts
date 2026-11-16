import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { login as kakaoLogin, logout as kakaoLogout } from '@react-native-seoul/kakao-login';

/** 사용자가 로그인 창을 닫았을 때. 오류 문구를 보여 주지 않고 조용히 넘어간다. */
export class SocialCancelled extends Error {
  constructor() {
    super('로그인을 취소했어요.');
    this.name = 'SocialCancelled';
  }
}

// 클라이언트 ID 는 비밀 값이 아니다(앱에 들어가는 공개 값). app/.env 에서 읽는다.
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

let googleReady = false;

function ensureGoogle(): void {
  if (googleReady) return;
  GoogleSignin.configure({
    iosClientId: GOOGLE_IOS_CLIENT_ID,
    webClientId: GOOGLE_WEB_CLIENT_ID,
  });
  googleReady = true;
}

/** Google 로그인 창을 띄우고, 서버로 보낼 id_token 을 돌려준다. */
export async function getGoogleIdToken(): Promise<string> {
  ensureGoogle();
  try {
    await GoogleSignin.hasPlayServices();
    // 라이브러리 버전에 따라 결과 모양이 다르다({ type, data: { idToken } } 또는 { idToken }).
    const response: any = await GoogleSignin.signIn();
    if (response?.type === 'cancelled') throw new SocialCancelled();

    const idToken: string | undefined = response?.data?.idToken ?? response?.idToken;
    if (!idToken) throw new Error('Google에서 로그인 정보를 받지 못했어요. 다시 시도해 주세요.');
    return idToken;
  } catch (e: any) {
    if (e instanceof SocialCancelled || e?.code === statusCodes.SIGN_IN_CANCELLED) {
      throw new SocialCancelled();
    }
    throw e;
  }
}

/** Kakao 로그인 창(카카오톡 앱 또는 웹)을 띄우고, 서버로 보낼 액세스 토큰을 돌려준다. */
export async function getKakaoAccessToken(): Promise<string> {
  try {
    const token = await kakaoLogin();
    if (!token?.accessToken) throw new Error('Kakao에서 로그인 정보를 받지 못했어요. 다시 시도해 주세요.');
    return token.accessToken;
  } catch (e: any) {
    const code = String(e?.code ?? '');
    const message = String(e?.message ?? '').toLowerCase();
    if (code === 'E_CANCELLED_OPERATION' || message.includes('cancel')) {
      throw new SocialCancelled();
    }
    throw e;
  }
}

/**
 * 앱에서 로그아웃할 때 소셜 쪽 로그인도 함께 풀어 둔다(다음 로그인 때 계정을 다시 고를 수 있게).
 * 소셜로 로그인한 적이 없으면 실패할 수 있어서 오류는 모두 무시한다.
 */
export async function socialSignOut(): Promise<void> {
  try {
    await GoogleSignin.signOut();
  } catch {
    // 무시
  }
  try {
    await kakaoLogout();
  } catch {
    // 무시
  }
}
