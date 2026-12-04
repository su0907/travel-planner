package com.travelplanner.server.auth;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AuthIdentityRepository extends JpaRepository<AuthIdentity, Long> {

    Optional<AuthIdentity> findByProviderAndProviderUserId(String provider, String providerUserId);

    /** 계정을 지울 때 그 사용자의 소셜 연결을 모두 지운다(트랜잭션 안에서 부른다). */
    void deleteByUserId(Long userId);
}
