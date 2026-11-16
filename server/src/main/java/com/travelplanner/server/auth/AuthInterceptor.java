package com.travelplanner.server.auth;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * /api/** 요청에서 Authorization: Bearer 토큰을 확인하고, 사용자 id 를 요청 속성(USER_ID)에 담는다.
 * 컨트롤러는 @RequestAttribute(AuthInterceptor.USER_ID) Long userId 로 받아 쓴다.
 * 가입·로그인 같이 로그인 전에 부르는 주소는 AuthWebConfig 에서 제외한다.
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String USER_ID = "authUserId";

    private static final String BEARER = "Bearer ";

    private final JwtService jwt;

    public AuthInterceptor(JwtService jwt) {
        this.jwt = jwt;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String header = request.getHeader("Authorization");
        if (header == null || !header.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
            throw new AuthException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        }
        long userId = jwt.verify(header.substring(BEARER.length()).trim());
        request.setAttribute(USER_ID, userId);
        return true;
    }
}
