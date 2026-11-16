package com.travelplanner.server.auth;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** 외부 로그인 서버(Google 키 목록, Kakao 사용자 정보)에 GET 요청을 보내는 작은 도우미. */
final class Http {

    private static final HttpClient CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    private Http() {
    }

    /** 응답 코드가 200 이 아니거나 연결에 실패했을 때 던진다. status 가 -1 이면 연결 실패. */
    static final class Failure extends RuntimeException {
        private final int status;

        Failure(int status, Throwable cause) {
            super("HTTP 요청 실패 (status=" + status + ")", cause);
            this.status = status;
        }

        int status() {
            return status;
        }
    }

    /** 테스트에서 바꿔 끼울 수 있게 함수 형태로 둔다. bearer 가 null 이면 인증 헤더를 보내지 않는다. */
    @FunctionalInterface
    interface Getter {
        String get(String url, String bearer);
    }

    static String get(String url, String bearer) {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(5))
                .GET();
        if (bearer != null) {
            builder.header("Authorization", "Bearer " + bearer);
        }
        try {
            HttpResponse<String> response =
                    CLIENT.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                throw new Failure(response.statusCode(), null);
            }
            return response.body();
        } catch (IOException e) {
            throw new Failure(-1, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Failure(-1, e);
        }
    }
}
