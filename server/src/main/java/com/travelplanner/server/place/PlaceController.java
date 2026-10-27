package com.travelplanner.server.place;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/places")
@RequiredArgsConstructor
public class PlaceController {

    private final GooglePlacesClient googlePlacesClient;

    @PostMapping("/search")
    public PlaceDto.SearchResponse search(@Valid @RequestBody PlaceDto.SearchRequest request) {
        return googlePlacesClient.searchText(request);
    }
}