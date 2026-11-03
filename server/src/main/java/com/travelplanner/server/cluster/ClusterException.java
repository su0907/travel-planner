package com.travelplanner.server.cluster;

import org.springframework.http.HttpStatus;

public class ClusterException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final HttpStatus status;

    public ClusterException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}