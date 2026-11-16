package com.travelplanner.server.auth;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 앱이 Kakao 로그인으로 받은 액세스 토큰을 검증하고 사용자 정보를 가져온다.
 * 토큰이 우리 앱(auth.kakao.app-id)에서 발급된 것인지 먼저 확인한다(다른 앱의 토큰을 받아들이지 않기 위해).
 * app-id 가 비어 있으면 Kakao 로그인은 꺼진다.
 */
@Component
public class KakaoTokenVerifier {

    private static final String TOKEN_INFO_URL = "https://kapi.kakao.com/v1/user/access_token_info";
    private static final String USER_ME_URL = "https://kapi.kakao.com/v2/user/me";
    private static final int MAX_TOKEN_LENGTH = 4096;

    private final String appId;
    private Http.Getter http = Http::get;

    public KakaoTokenVerifier(@Value("${auth.kakao.app-id:}") String appId) {
        this.appId = appId == null ? "" : appId.trim();
    }

    /** 테스트에서 외부 호출을 바꿔 끼운다. */
    void useForTest(Http.Getter http) {
        this.http = http;
    }

    public boolean enabled() {
        return !appId.isEmpty();
    }

    public SocialProfile verify(String accessToken) {
        if (!enabled()) {
            throw new AuthException(HttpStatus.SERVICE_UNAVAILABLE, "Kakao 로그인이 설정되지 않았어요.");
        }
        if (accessToken == null || accessToken.isBlank() || accessToken.length() > MAX_TOKEN_LENGTH) {
            throw invalid();
        }

        try {
            Map<String, Object> info = MiniJson.parseObject(http.get(TOKEN_INFO_URL, accessToken));
            Long tokenAppId = MiniJson.lng(info, "app_id");
            if (tokenAppId == null || !String.valueOf(tokenAppId).equals(appId)) {
                throw invalid();
            }

            Map<String, Object> me = MiniJson.parseObject(http.get(USER_ME_URL, accessToken));
            Long id = MiniJson.lng(me, "id");
            if (id == null) {
                throw invalid();
            }

            Map<String, Object> account = MiniJson.obj(me, "kakao_account");
            String email = null;
            boolean verified = false;
            String nickname = null;
            if (account != null) {
                email = MiniJson.str(account, "email");
                verified = MiniJson.truthy(account.get("is_email_valid"))
                        && MiniJson.truthy(account.get("is_email_verified"));
                Map<String, Object> profile = MiniJson.obj(account, "profile");
                if (profile != null) {
                    nickname = MiniJson.str(profile, "nickname");
                }
            }
            return new SocialProfile(SocialProfile.KAKAO, String.valueOf(id), email, verified, nickname);
        } catch (AuthException e) {
            throw e;
        } catch (Http.Failure e) {
            if (e.status() == 400 || e.status() == 401) {
                throw invalid();
            }
            throw new AuthException(HttpStatus.BAD_GATEWAY, "Kakao 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
        } catch (RuntimeException e) {
            throw invalid();
        }
    }

    private AuthException invalid() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "Kakao 로그인 정보를 확인하지 못했어요. 다시 시도해 주세요.");
    }
}
