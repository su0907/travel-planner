package com.travelplanner.server.place;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.travelplanner.server.route.RouteException;
import com.travelplanner.server.trip.PlaceDetailsClient;
import com.travelplanner.server.trip.TripDto;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/places")
@RequiredArgsConstructor
public class PlaceController {

    private final GooglePlacesClient googlePlacesClient;
    private final PlaceDetailsClient placeDetailsClient;

    @PostMapping("/search")
    public PlaceDto.SearchResponse search(@Valid @RequestBody PlaceDto.SearchRequest request) {
        return googlePlacesClient.searchText(request);
    }

    /** 지도에서 누른 장소처럼 placeId만 아는 장소의 이름·주소·좌표를 돌려준다. */
    @GetMapping("/{placeId}")
    public PlaceDto.PlaceResult details(@PathVariable("placeId") String placeId) {
        TripDto.PlaceView view = placeDetailsClient.find(placeId)
                .filter(place -> place.name() != null
                        && place.latitude() != null && place.longitude() != null)
                .orElseThrow(() -> new RouteException(HttpStatus.NOT_FOUND, "장소 정보를 찾을 수 없습니다."));

        return new PlaceDto.PlaceResult(
                view.placeId(),
                view.name(),
                view.address(),
                view.latitude(),
                view.longitude());
    }
}
