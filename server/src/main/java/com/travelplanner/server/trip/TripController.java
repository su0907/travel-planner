package com.travelplanner.server.trip;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/trips")
public class TripController {

    private final TripService tripService;

    public TripController(TripService tripService) {
        this.tripService = tripService;
    }

    @GetMapping
    public List<TripSummary> list() {
        return tripService.list();
    }

    @GetMapping("/{id}")
    public TripDto.Detail get(@PathVariable Long id) {
        return tripService.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TripSummary create(@Valid @RequestBody TripDto.SaveRequest request) {
        return tripService.create(request);
    }

    @PutMapping("/{id}")
    public TripSummary update(@PathVariable Long id, @Valid @RequestBody TripDto.SaveRequest request) {
        return tripService.update(id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        tripService.delete(id);
        return ResponseEntity.noContent().build();
    }
}