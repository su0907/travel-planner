package com.travelplanner.server.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.Map;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 이 서버가 발급하는 로그인 토큰(JWT, HS256).
 * 알고리즘은 HS256 하나로 고정하고, 헤더가 정확히 같을 때만 받아들인다(알고리즘 바꿔치기 방지).
 */
@Component
public class JwtService {

    private static final Logger log = LoggerFactory.getLogger(JwtService.class);

    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64D = Base64.getUrlDecoder();
    private static final String HEADER = B64.encodeToString(
            "{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
    private static final int MIN_SECRET_BYTES = 32;

    private final byte[] secret;
    private final long ttlSeconds;
    private Clock clock = Clock.systemUTC();

    public JwtService(
            @Value("${auth.jwt-secret:}") String secret,
            @Value("${auth.token-days:30}") long tokenDays) {
        if (secret == null || secret.isBlank()) {
            byte[] random = new byte[48];
            new SecureRandom().nextBytes(random);
            this.secret = random;
            log.warn("auth.jwt-secret 이 설정되지 않아 임시 키를 만들었어요. 서버를 다시 시작하면 모든 로그인이 풀려요. "
                    + "application-local.yml 에 auth.jwt-secret 을 설정해 주세요.");
        } else {
            byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
            if (bytes.length < MIN_SECRET_BYTES) {
                throw new IllegalStateException("auth.jwt-secret 은 32자 이상이어야 해요.");
            }
            this.secret = bytes;
        }
        this.ttlSeconds = Math.max(1, tokenDays) * 24L * 60 * 60;
    }

    /** 테스트에서 시계를 바꿔 끼운다. */
    void useClock(Clock clock) {
        this.clock = clock;
    }

    public String issue(long userId) {
        long now = clock.instant().getEpochSecond();
        String payload = "{\"sub\":\"" + userId + "\",\"iat\":" + now + ",\"exp\":" + (now + ttlSeconds) + "}";
        String signingInput = HEADER + "." + B64.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return signingInput + "." + B64.encodeToString(sign(signingInput));
    }

    /** 올바르고 만료되지 않은 토큰이면 사용자 id 를, 아니면 401 AuthException 을 던진다. */
    public long verify(String token) {
        try {
            if (token == null || token.length() > 2048) {
                throw invalid();
            }
            String[] parts = token.split("\\.", -1);
            if (parts.length != 3 || !HEADER.equals(parts[0])) {
                throw invalid();
            }
            byte[] expected = sign(parts[0] + "." + parts[1]);
            byte[] actual = B64D.decode(parts[2]);
            if (!MessageDigest.isEqual(expected, actual)) {
                throw invalid();
            }
            Map<String, Object> claims =
                    MiniJson.parseObject(new String(B64D.decode(parts[1]), StandardCharsets.UTF_8));
            Long exp = MiniJson.lng(claims, "exp");
            if (exp == null || exp <= clock.instant().getEpochSecond()) {
                throw new AuthException(HttpStatus.UNAUTHORIZED, "로그인이 만료됐어요. 다시 로그인해 주세요.");
            }
            String sub = MiniJson.str(claims, "sub");
            if (sub == null) {
                throw invalid();
            }
            return Long.parseLong(sub);
        } catch (AuthException e) {
            throw e;
        } catch (RuntimeException e) {
            throw invalid();
        }
    }

    private byte[] sign(String signingInput) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(signingInput.getBytes(StandardCharsets.US_ASCII));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("토큰 서명을 계산할 수 없어요.", e);
        }
    }

    private AuthException invalid() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "로그인 정보가 올바르지 않아요. 다시 로그인해 주세요.");
    }
}
