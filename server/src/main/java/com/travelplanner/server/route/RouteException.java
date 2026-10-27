package com.travelplanner.server.route;

import org.springframework.http.HttpStatus;

public class RouteException extends RuntimeException {

    private final HttpStatus status;

    public RouteException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}