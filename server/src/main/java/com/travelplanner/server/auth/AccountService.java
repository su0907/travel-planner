package com.travelplanner.server.auth;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.travelplanner.server.trip.TripRepository;
import com.travelplanner.server.trip.TripSummary;

/** 계정 삭제. 사용자가 저장한 여행(일차·장소 포함)과 소셜 연결, 사용자 정보를 한 번에 지운다. */
@Service
public class AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountService.class);

    private final UserRepository users;
    private final AuthIdentityRepository identities;
    private final TripRepository trips;

    public AccountService(UserRepository users, AuthIdentityRepository identities, TripRepository trips) {
        this.users = users;
        this.identities = identities;
        this.trips = trips;
    }

    /**
     * 하나라도 실패하면 전부 되돌린다(트랜잭션). 여행은 하나씩 불러서 지워야
     * 일차·장소가 함께 지워진다. 로그에는 개인정보 없이 사용자 id 와 지운 여행 수만 남긴다.
     */
    @Transactional
    public void deleteAccount(long userId) {
        User user = users.findById(userId)
                .orElseThrow(() -> new AuthException(HttpStatus.UNAUTHORIZED, "계정을 찾을 수 없어요. 다시 로그인해 주세요."));

        List<TripSummary> mine = trips.findSummaries(userId);
        for (TripSummary summary : mine) {
            trips.findByIdAndUserId(summary.id(), userId).ifPresent(trips::delete);
        }
        identities.deleteByUserId(userId);
        users.delete(user);

        log.info("계정 삭제 완료: userId={}, 삭제한 여행 {}개", userId, mine.size());
    }
}
