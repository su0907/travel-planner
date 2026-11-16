package com.travelplanner.server.auth;

/** 소셜 로그인(Google, Kakao)이 확인해 준 사용자 정보. */
public record SocialProfile(
        String provider,
        String providerUserId,
        String email,
        boolean emailVerified,
        String name) {

    public static final String GOOGLE = "GOOGLE";
    public static final String KAKAO = "KAKAO";

    /** 제공자가 소유를 확인한 이메일만 돌려준다. 확인되지 않았으면 null. */
    public String verifiedEmail() {
        return emailVerified && email != null && !email.isBlank() ? email : null;
    }
}
