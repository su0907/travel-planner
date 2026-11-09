package com.travelplanner.server.schedule;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ScheduleExceptionHandler {

    @ExceptionHandler(ScheduleException.class)
    public ResponseEntity<Map<String, Object>> handle(ScheduleException e) {
        return ResponseEntity.status(e.getStatus()).body(Map.of(
                "status", e.getStatus().value(),
                "message", e.getMessage()));
    }
}