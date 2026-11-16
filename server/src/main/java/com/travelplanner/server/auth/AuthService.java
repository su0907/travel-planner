package com.travelplanner.server.auth;

import java.util.Locale;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final String DEFAULT_NAME = "여행자";
    private static final int MAX_NAME = 50;

    private final UserRepository users;
    private final AuthIdentityRepository identities;
    private final PasswordHasher hasher;
    private final JwtService jwt;
    private final GoogleTokenVerifier google;
    private final KakaoTokenVerifier kakao;

    public AuthService(UserRepository users, AuthIdentityRepository identities, PasswordHasher hasher,
                       JwtService jwt, GoogleTokenVerifier google, KakaoTokenVerifier kakao) {
        this.users = users;
        this.identities = identities;
        this.hasher = hasher;
        this.jwt = jwt;
        this.google = google;
        this.kakao = kakao;
    }

    public AuthDto.ProvidersView providers() {
        return new AuthDto.ProvidersView(google.enabled(), kakao.enabled());
    }

    // ===== 이메일 =====

    @Transactional
    public AuthDto.AuthResponse signup(AuthDto.SignupRequest request) {
        String email = normalizeEmail(request.email());
        if (email == null) {
            throw new AuthException(HttpStatus.BAD_REQUEST, "이메일 형식이 올바르지 않아요.");
        }
        String password = request.password();
        if (password == null || password.length() < 8 || password.length() > 100) {
            throw new AuthException(HttpStatus.BAD_REQUEST, "비밀번호는 8자 이상 100자 이하로 입력해 주세요.");
        }
        if (users.existsByEmail(email)) {
            throw new AuthException(HttpStatus.CONFLICT, "이미 가입된 이메일이에요. 로그인해 주세요.");
        }

        String name = pickName(request.displayName(), email);
        User user = users.save(new User(email, hasher.hash(password), name));
        return respond(user);
    }

    @Transactional(readOnly = true)
    public AuthDto.AuthResponse login(AuthDto.LoginRequest request) {
        String email = normalizeEmail(request.email());
        User user = email == null ? null : users.findByEmail(email).orElse(null);

        if (user == null || !user.hasPassword()) {
            // 계정이 없어도 같은 시간이 걸리게 하고, 같은 메시지를 돌려준다.
            hasher.burn(request.password());
            throw badCredentials();
        }
        if (!hasher.matches(request.password(), user.getPasswordHash())) {
            throw badCredentials();
        }
        return respond(user);
    }

    // ===== 소셜 =====

    @Transactional
    public AuthDto.AuthResponse loginWithGoogle(String idToken) {
        return loginWithProfile(google.verify(idToken));
    }

    @Transactional
    public AuthDto.AuthResponse loginWithKakao(String accessToken) {
        return loginWithProfile(kakao.verify(accessToken));
    }

    /**
     * 이미 연결된 소셜 계정이면 그 사용자로, 처음이면 새 사용자를 만들어 로그인시킨다.
     * 같은 이메일의 기존 사용자가 있어도 비밀번호가 있는(이메일 소유를 확인하지 않은) 계정에는 합치지 않는다.
     * 남이 먼저 내 이메일로 가입해 두었다가 내 소셜 계정을 가로채는 일을 막기 위해서다.
     */
    AuthDto.AuthResponse loginWithProfile(SocialProfile profile) {
        var linked = identities.findByProviderAndProviderUserId(profile.provider(), profile.providerUserId());
        if (linked.isPresent()) {
            User user = users.findById(linked.get().getUserId())
                    .orElseThrow(() -> new AuthException(HttpStatus.UNAUTHORIZED, "계정을 찾을 수 없어요."));
            return respond(user);
        }

        String email = normalizeEmail(profile.verifiedEmail());
        User existing = email == null ? null : users.findByEmail(email).orElse(null);

        User user;
        if (existing != null) {
            if (existing.hasPassword()) {
                throw new AuthException(HttpStatus.CONFLICT,
                        "이 이메일은 이미 이메일 계정으로 가입돼 있어요. 이메일로 로그인해 주세요.");
            }
            user = existing;
        } else {
            user = users.save(new User(email, null, pickName(profile.name(), email)));
        }
        identities.save(new AuthIdentity(user.getId(), profile.provider(), profile.providerUserId()));
        return respond(user);
    }

    // ===== 내 정보 =====

    @Transactional(readOnly = true)
    public AuthDto.UserView me(long userId) {
        User user = users.findById(userId)
                .orElseThrow(() -> new AuthException(HttpStatus.UNAUTHORIZED, "계정을 찾을 수 없어요. 다시 로그인해 주세요."));
        return view(user);
    }

    // ===== 내부 =====

    private AuthDto.AuthResponse respond(User user) {
        return new AuthDto.AuthResponse(jwt.issue(user.getId()), view(user));
    }

    private AuthDto.UserView view(User user) {
        return new AuthDto.UserView(user.getId(), user.getEmail(), user.getDisplayName());
    }

    /** 앞뒤 공백을 지우고 소문자로 바꾼다. 형식이 이상하면 null. */
    private String normalizeEmail(String raw) {
        if (raw == null) {
            return null;
        }
        String email = raw.trim().toLowerCase(Locale.ROOT);
        if (email.isEmpty() || email.length() > 254 || !EMAIL.matcher(email).matches()) {
            return null;
        }
        return email;
    }

    private String pickName(String preferred, String email) {
        String name = preferred == null ? "" : preferred.trim();
        if (name.isEmpty() && email != null) {
            name = email.substring(0, email.indexOf('@'));
        }
        if (name.isEmpty()) {
            name = DEFAULT_NAME;
        }
        return name.length() > MAX_NAME ? name.substring(0, MAX_NAME) : name;
    }

    private AuthException badCredentials() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "이메일 또는 비밀번호가 올바르지 않아요.");
    }
}
