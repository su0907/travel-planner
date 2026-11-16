package com.travelplanner.server.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDto {

    private AuthDto() {
    }

    public record SignupRequest(
            @NotBlank(message = "이메일을 입력해 주세요.")
            @Size(max = 254, message = "이메일이 너무 길어요.")
            String email,

            @NotBlank(message = "비밀번호를 입력해 주세요.")
            @Size(min = 8, max = 100, message = "비밀번호는 8자 이상 100자 이하로 입력해 주세요.")
            String password,

            @Size(max = 50, message = "이름은 50자 이하로 입력해 주세요.")
            String displayName) {
    }

    public record LoginRequest(
            @NotBlank(message = "이메일을 입력해 주세요.")
            @Size(max = 254, message = "이메일이 너무 길어요.")
            String email,

            @NotBlank(message = "비밀번호를 입력해 주세요.")
            @Size(max = 100, message = "비밀번호가 너무 길어요.")
            String password) {
    }

    public record GoogleLoginRequest(
            @NotBlank(message = "Google 로그인 정보가 없어요.")
            String idToken) {
    }

    public record KakaoLoginRequest(
            @NotBlank(message = "Kakao 로그인 정보가 없어요.")
            String accessToken) {
    }

    public record UserView(Long id, String email, String displayName) {
    }

    /** token 은 앱이 안전한 저장소에 보관하고 이후 요청마다 Authorization: Bearer 로 보낸다. */
    public record AuthResponse(String token, UserView user) {
    }

    /** 이 서버에서 켜져 있는 소셜 로그인. 이메일 로그인은 항상 켜져 있다. */
    public record ProvidersView(boolean google, boolean kakao) {
    }
}
