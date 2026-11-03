package com.travelplanner.server.cluster;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 다른 API의 오류 형식({status, message})과 맞춘다. 이 컨트롤러에만 적용된다. */
@RestControllerAdvice(assignableTypes = ClusterController.class)
public class ClusterExceptionHandler {

    @ExceptionHandler(ClusterException.class)
    public ResponseEntity<Map<String, Object>> handleCluster(ClusterException e) {
        return body(e.getStatus(), e.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleInvalid(MethodArgumentNotValidException e) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .limit(3)
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .collect(Collectors.joining(" / "));
        return body(HttpStatus.BAD_REQUEST, message.isBlank() ? "요청 값이 올바르지 않습니다." : message);
    }

    private ResponseEntity<Map<String, Object>> body(HttpStatus status, String message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", status.value());
        body.put("message", message);
        return ResponseEntity.status(status).body(body);
    }
}