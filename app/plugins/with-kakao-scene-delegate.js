const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const IMPORT_LINE = 'import kakao_login';
const MARKER = 'isKakaoTalkLoginUrl';

const HANDLER = `  // [with-kakao-scene-delegate] 카카오톡에서 돌아온 로그인 결과를 카카오 SDK 로 넘긴다.
  override func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      if kakao_login.RNKakaoLogins.isKakaoTalkLoginUrl(context.url) {
        _ = kakao_login.RNKakaoLogins.handleOpen(context.url)
        return
      }
    }
    super.scene(scene, openURLContexts: URLContexts)
  }
`;

/**
 * 새 Expo 의 SceneDelegate 구조에서는 @react-native-seoul/kakao-login 의 기본 플러그인이
 * 주소 처리 코드를 넣을 자리를 찾지 못한다. 그래서 SceneDelegate.swift 를 직접 고친다.
 * prebuild 를 다시 해도 같은 코드가 들어가도록 여러 번 실행해도 안전하게 만들었다.
 */
function patchSceneDelegate(contents) {
  if (contents.includes(MARKER)) return contents;

  let next = contents;
  if (!next.includes(IMPORT_LINE)) {
    next = next.replace(/^(internal import Expo|import Expo)\s*$/m, `$1\n${IMPORT_LINE}`);
    if (!next.includes(IMPORT_LINE)) next = `${IMPORT_LINE}\n${next}`;
  }

  const extensionPoint = /^\s*\/\/ Extension point for config plugins\.\s*$/m;
  if (extensionPoint.test(next)) {
    next = next.replace(extensionPoint, HANDLER);
  } else {
    const lastBrace = next.lastIndexOf('}');
    if (lastBrace === -1) throw new Error('SceneDelegate.swift 구조를 인식하지 못했어요.');
    next = `${next.slice(0, lastBrace)}\n${HANDLER}${next.slice(lastBrace)}`;
  }
  return next;
}

module.exports = function withKakaoSceneDelegate(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const file = path.join(
        cfg.modRequest.platformProjectRoot,
        cfg.modRequest.projectName,
        'SceneDelegate.swift'
      );
      if (!fs.existsSync(file)) {
        console.warn('[with-kakao-scene-delegate] SceneDelegate.swift 가 없어 건너뜁니다.');
        return cfg;
      }
      const before = fs.readFileSync(file, 'utf8');
      const after = patchSceneDelegate(before);
      if (after !== before) fs.writeFileSync(file, after);
      return cfg;
    },
  ]);
};

module.exports.patchSceneDelegate = patchSceneDelegate;
