package com.travelplanner.server.cluster;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/cluster")
public class ClusterController {

    private final ClusterService clusterService;

    public ClusterController(ClusterService clusterService) {
        this.clusterService = clusterService;
    }

    /** 장소들을 dayCount 개의 일차로 나눈다. */
    @PostMapping
    public ClusterDto.Response split(@Valid @RequestBody ClusterDto.Request request) {
        return clusterService.split(request);
    }
}