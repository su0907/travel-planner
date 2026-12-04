package com.travelplanner.server.auth;

import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * /api/** 요청 횟수를 1분 단위로 제한한다. AuthInterceptor 다음에 실행되어야 한다.
 * - 로그인한 사용자: 사용자 id 기준. 일반 요청과, 외부 API 를 부르는 무거운 요청을 따로 센다.
 * - 로그인 전 요청(가입·로그인): 접속 IP 기준.
 * 한도를 넘으면 429 로 응답한다. 서버 한 대에서만 동작하는 메모리 방식이다.
 */
@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final long WINDOW_MILLIS = 60_000L;
    private static final int SWEEP_EVERY = 2_000;
    private static final List<String> HEAVY_PREFIXES = List.of("/api/routes", "/api/cluster", "/api/places");

    private final int anonymousLimit;
    private final int heavyLimit;
    private final int defaultLimit;

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final AtomicInteger calls = new AtomicInteger();

    public RateLimitInterceptor(
            @Value("${ratelimit.anonymous-per-minute:20}") int anonymousLimit,
            @Value("${ratelimit.heavy-per-minute:60}") int heavyLimit,
            @Value("${ratelimit.default-per-minute:300}") int defaultLimit) {
        this.anonymousLimit = anonymousLimit;
        this.heavyLimit = heavyLimit;
        this.defaultLimit = defaultLimit;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        long now = System.currentTimeMillis();
        sweepSometimes(now);

        Object userId = request.getAttribute(AuthInterceptor.USER_ID);
        long wait;
        if (userId == null) {
            wait = check("ip:" + request.getRemoteAddr(), anonymousLimit, now);
        } else {
            wait = check("all:" + userId, defaultLimit, now);
            if (wait == 0 && isHeavy(request.getRequestURI())) {
                wait = check("heavy:" + userId, heavyLimit, now);
            }
        }
        if (wait > 0) {
            response.setHeader("Retry-After", String.valueOf(wait));
            throw new AuthException(HttpStatus.TOO_MANY_REQUESTS, "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.");
        }
        return true;
    }

    private static boolean isHeavy(String uri) {
        for (String prefix : HEAVY_PREFIXES) {
            if (uri.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    /** 허용되면 0, 한도를 넘었으면 다시 시도할 수 있을 때까지 남은 초. */
    private long check(String key, int limit, long now) {
        Window window = windows.computeIfAbsent(key, k -> new Window(now));
        synchronized (window) {
            if (now - window.start >= WINDOW_MILLIS) {
                window.start = now;
                window.count = 0;
            }
            window.count++;
            if (window.count <= limit) {
                return 0;
            }
            return Math.max(1, (window.start + WINDOW_MILLIS - now + 999) / 1000);
        }
    }

    private void sweepSometimes(long now) {
        if (calls.incrementAndGet() % SWEEP_EVERY == 0) {
            windows.entrySet().removeIf(e -> now - e.getValue().start >= WINDOW_MILLIS * 2);
        }
    }

    private static final class Window {
        volatile long start;
        int count;

        Window(long start) {
            this.start = start;
        }
    }
}
