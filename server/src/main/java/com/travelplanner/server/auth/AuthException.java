package com.travelplanner.server.auth;

import org.springframework.http.HttpStatus;

/** 로그인·인증 과정에서 사용자에게 알려 줄 오류. status 가 그대로 응답 코드가 된다. */
public class AuthException extends RuntimeException {

    private final HttpStatus status;

    public AuthException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
