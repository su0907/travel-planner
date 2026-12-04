// app.json 의 설정에 지도 키를 얹어 주는 파일이다.
// 구글 지도 키는 app/.env 의 GOOGLE_MAPS_IOS_KEY, GOOGLE_MAPS_ANDROID_KEY 에서 읽는다(저장소에는 올라가지 않는다).
// react-native-maps 가 제공하는 자체 플러그인을 쓰면 최신 버전의 구글 지도 부품이 올바르게 들어간다.
module.exports = ({ config }) => {
  const iosKey = process.env.GOOGLE_MAPS_IOS_KEY;
  const androidKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const plugins = [...(config.plugins ?? [])];

  const mapsOptions = {};
  if (iosKey) {
    mapsOptions.iosGoogleMapsApiKey = iosKey;
  } else {
    console.warn('[app.config] GOOGLE_MAPS_IOS_KEY 가 없어 iOS 지도 키를 넣지 않았어요. app/.env 를 확인하세요.');
  }
  if (androidKey) {
    mapsOptions.androidGoogleMapsApiKey = androidKey;
  } else {
    console.warn('[app.config] GOOGLE_MAPS_ANDROID_KEY 가 없어 안드로이드 지도 키를 넣지 않았어요. app/.env 를 확인하세요.');
  }
  if (Object.keys(mapsOptions).length > 0) {
    plugins.push(['react-native-maps', mapsOptions]);
  }

  return { ...config, plugins };
};