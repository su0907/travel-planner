package com.travelplanner.server.route;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/routes")
@RequiredArgsConstructor
public class RouteController {

    private final GoogleRoutesClient googleRoutesClient;

    @PostMapping
    public RouteDto.Response computeRoute(@Valid @RequestBody RouteDto.Request request) {
        return googleRoutesClient.computeRoutes(request);
    }
}