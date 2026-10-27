package com.travelplanner.server.trip;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class TripExceptionHandler {

    @ExceptionHandler(TripException.class)
    public ResponseEntity<Map<String, Object>> handle(TripException e) {
        return ResponseEntity.status(e.getStatus()).body(Map.of(
                "status", e.getStatus().value(),
                "message", e.getMessage()));
    }
}