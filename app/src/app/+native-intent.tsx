/**
 * 외부 앱(카카오톡, Google 로그인 창)이 로그인 결과를 들고 앱으로 돌아올 때 들어오는 주소를
 * 화면 이동으로 해석하지 않도록 걸러 낸다. 이 주소의 처리는 각 소셜 SDK 가 맡는다.
 * 이 파일이 없으면 expo-router 가 "Unmatched Route" 화면을 띄운다.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const lower = path.toLowerCase();
  if (lower.includes('oauth') || lower.includes('googleusercontent') || lower.includes('kakao')) {
    return '/login';
  }
  return path;
}
