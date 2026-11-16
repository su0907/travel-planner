package com.travelplanner.server.auth;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    /** 어떤 소셜 로그인이 켜져 있는지(로그인 화면에서 버튼을 보여 줄지 정하는 데 쓴다). */
    @GetMapping("/providers")
    public AuthDto.ProvidersView providers() {
        return authService.providers();
    }

    @PostMapping("/signup")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthDto.AuthResponse signup(@Valid @RequestBody AuthDto.SignupRequest request) {
        return authService.signup(request);
    }

    @PostMapping("/login")
    public AuthDto.AuthResponse login(@Valid @RequestBody AuthDto.LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/google")
    public AuthDto.AuthResponse google(@Valid @RequestBody AuthDto.GoogleLoginRequest request) {
        return authService.loginWithGoogle(request.idToken());
    }

    @PostMapping("/kakao")
    public AuthDto.AuthResponse kakao(@Valid @RequestBody AuthDto.KakaoLoginRequest request) {
        return authService.loginWithKakao(request.accessToken());
    }

    /** 토큰이 아직 유효한지, 누구의 것인지 확인한다(앱을 켤 때 부른다). */
    @GetMapping("/me")
    public AuthDto.UserView me(@RequestAttribute(AuthInterceptor.USER_ID) Long userId) {
        return authService.me(userId);
    }
}
