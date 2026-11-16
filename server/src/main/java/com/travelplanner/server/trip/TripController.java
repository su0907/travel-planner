package com.travelplanner.server.trip;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.travelplanner.server.auth.AuthInterceptor;

import jakarta.validation.Valid;

/** 로그인한 사용자 자신의 여행만 다룬다. userId 는 AuthInterceptor 가 토큰에서 꺼내 넣어 준다. */
@RestController
@RequestMapping("/api/trips")
public class TripController {

    private final TripService tripService;

    public TripController(TripService tripService) {
        this.tripService = tripService;
    }

    @GetMapping
    public List<TripSummary> list(@RequestAttribute(AuthInterceptor.USER_ID) Long userId) {
        return tripService.list(userId);
    }

    @GetMapping("/{id}")
    public TripDto.Detail get(@PathVariable Long id, @RequestAttribute(AuthInterceptor.USER_ID) Long userId) {
        return tripService.get(id, userId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TripSummary create(
            @RequestAttribute(AuthInterceptor.USER_ID) Long userId,
            @Valid @RequestBody TripDto.SaveRequest request) {
        return tripService.create(userId, request);
    }

    @PutMapping("/{id}")
    public TripSummary update(
            @PathVariable Long id,
            @RequestAttribute(AuthInterceptor.USER_ID) Long userId,
            @Valid @RequestBody TripDto.SaveRequest request) {
        return tripService.update(id, userId, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id, @RequestAttribute(AuthInterceptor.USER_ID) Long userId) {
        tripService.delete(id, userId);
        return ResponseEntity.noContent().build();
    }
}
