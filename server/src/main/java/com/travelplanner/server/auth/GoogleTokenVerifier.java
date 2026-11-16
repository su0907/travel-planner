package com.travelplanner.server.auth;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.time.Clock;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 앱이 Google 로그인으로 받은 id_token 을 검증한다.
 * Google 의 공개 키 목록(JWKS)으로 서명(RS256)을 확인하고, 발급자·대상(우리 앱의 클라이언트 ID)·만료를 검사한다.
 * auth.google.client-ids 에 허용할 클라이언트 ID(iOS, 웹 등)를 쉼표로 적는다. 비어 있으면 Google 로그인은 꺼진다.
 */
@Component
public class GoogleTokenVerifier {

    private static final String JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
    private static final Set<String> ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");
    private static final long LEEWAY_SECONDS = 60;
    private static final long MIN_REFETCH_MILLIS = 60_000;
    private static final int MAX_TOKEN_LENGTH = 8192;
    private static final Base64.Decoder B64D = Base64.getUrlDecoder();

    private final Set<String> clientIds;
    private final Map<String, PublicKey> keys = new HashMap<>();
    private long lastFetchMillis;
    private boolean fetched;

    private Supplier<String> jwksFetcher = () -> Http.get(JWKS_URL, null);
    private Clock clock = Clock.systemUTC();

    public GoogleTokenVerifier(@Value("${auth.google.client-ids:}") String clientIds) {
        this.clientIds = Arrays.stream(clientIds.split(","))
                .map(String::trim)
                .filter(id -> !id.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    /** 테스트에서 외부 호출과 시계를 바꿔 끼운다. */
    void useForTest(Supplier<String> jwksFetcher, Clock clock) {
        this.jwksFetcher = jwksFetcher;
        this.clock = clock;
    }

    public boolean enabled() {
        return !clientIds.isEmpty();
    }

    public SocialProfile verify(String idToken) {
        if (!enabled()) {
            throw new AuthException(HttpStatus.SERVICE_UNAVAILABLE, "Google 로그인이 설정되지 않았어요.");
        }
        try {
            return doVerify(idToken);
        } catch (AuthException e) {
            throw e;
        } catch (RuntimeException | GeneralSecurityException e) {
            throw invalid();
        }
    }

    private SocialProfile doVerify(String idToken) throws GeneralSecurityException {
        if (idToken == null || idToken.length() > MAX_TOKEN_LENGTH) {
            throw invalid();
        }
        String[] parts = idToken.split("\\.", -1);
        if (parts.length != 3) {
            throw invalid();
        }

        Map<String, Object> header = MiniJson.parseObject(utf8(B64D.decode(parts[0])));
        if (!"RS256".equals(MiniJson.str(header, "alg"))) {
            throw invalid();
        }
        String kid = MiniJson.str(header, "kid");
        if (kid == null) {
            throw invalid();
        }
        PublicKey key = keyFor(kid);
        if (key == null) {
            throw invalid();
        }

        Signature signature = Signature.getInstance("SHA256withRSA");
        signature.initVerify(key);
        signature.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        if (!signature.verify(B64D.decode(parts[2]))) {
            throw invalid();
        }

        Map<String, Object> claims = MiniJson.parseObject(utf8(B64D.decode(parts[1])));
        String issuer = MiniJson.str(claims, "iss");
        if (issuer == null || !ISSUERS.contains(issuer)) {
            throw invalid();
        }
        if (!audienceMatches(claims.get("aud"))) {
            throw invalid();
        }
        Long exp = MiniJson.lng(claims, "exp");
        if (exp == null || exp + LEEWAY_SECONDS < clock.instant().getEpochSecond()) {
            throw new AuthException(HttpStatus.UNAUTHORIZED, "Google 로그인이 만료됐어요. 다시 시도해 주세요.");
        }
        String subject = MiniJson.str(claims, "sub");
        if (subject == null || subject.isBlank()) {
            throw invalid();
        }

        return new SocialProfile(
                SocialProfile.GOOGLE,
                subject,
                MiniJson.str(claims, "email"),
                MiniJson.truthy(claims.get("email_verified")),
                MiniJson.str(claims, "name"));
    }

    private boolean audienceMatches(Object aud) {
        if (aud instanceof String single) {
            return clientIds.contains(single);
        }
        if (aud instanceof List<?> list) {
            return list.stream().anyMatch(item -> item instanceof String s && clientIds.contains(s));
        }
        return false;
    }

    /** kid 에 맞는 공개 키. 모르는 kid 면 키 목록을 다시 받아 오되, 1분에 한 번까지만 받는다. */
    private synchronized PublicKey keyFor(String kid) {
        PublicKey key = keys.get(kid);
        if (key != null) {
            return key;
        }
        long now = clock.millis();
        if (fetched && now - lastFetchMillis < MIN_REFETCH_MILLIS) {
            return null;
        }
        refresh();
        fetched = true;
        lastFetchMillis = now;
        return keys.get(kid);
    }

    private void refresh() {
        String body;
        try {
            body = jwksFetcher.get();
        } catch (RuntimeException e) {
            throw new AuthException(HttpStatus.BAD_GATEWAY, "Google 서명 키를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.");
        }

        Map<String, PublicKey> fresh = new HashMap<>();
        try {
            if (MiniJson.parseObject(body).get("keys") instanceof List<?> items) {
                for (Object item : items) {
                    if (!(item instanceof Map<?, ?> raw)) {
                        continue;
                    }
                    @SuppressWarnings("unchecked")
                    Map<String, Object> jwk = (Map<String, Object>) raw;
                    String id = MiniJson.str(jwk, "kid");
                    String n = MiniJson.str(jwk, "n");
                    String e = MiniJson.str(jwk, "e");
                    if (id == null || n == null || e == null || !"RSA".equals(MiniJson.str(jwk, "kty"))) {
                        continue;
                    }
                    try {
                        fresh.put(id, KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(
                                new BigInteger(1, B64D.decode(n)), new BigInteger(1, B64D.decode(e)))));
                    } catch (GeneralSecurityException | IllegalArgumentException ignored) {
                        // 읽을 수 없는 키는 건너뛴다.
                    }
                }
            }
        } catch (RuntimeException e) {
            throw new AuthException(HttpStatus.BAD_GATEWAY, "Google 서명 키 형식이 올바르지 않아요.");
        }
        keys.clear();
        keys.putAll(fresh);
    }

    private static String utf8(byte[] bytes) {
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private AuthException invalid() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "Google 로그인 정보를 확인하지 못했어요. 다시 시도해 주세요.");
    }
}
