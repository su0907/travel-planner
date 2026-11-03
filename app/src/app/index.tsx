import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlacePanel } from '@/components/place-panel';
import { SearchBar } from '@/components/search-bar';
import { TripListModal } from '@/components/trip-list-modal';
import { useDayActions } from '@/hooks/use-day-actions';
import { useItinerary } from '@/hooks/use-itinerary';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { useTripStorage } from '@/hooks/use-trip-storage';
import type { Place } from '@/lib/api';
import { CONNECTOR_COLOR, dayColor } from '@/lib/overview';
import { decodePolyline, LEG_COLORS, type LatLng } from '@/lib/route';

// 일차 탭이 추가되어 이전(320)보다 조금 높게 잡는다.
const PANEL_HEIGHT = 360;

// 화면 맞춤 시 보장할 최소 범위(도). 약 0.03도 ≈ 3km. 값이 작을수록 더 확대된다.
const MIN_SPAN = 0.03;

// 검색 결과 목록이 위쪽을 가리므로, 결과를 맞출 때는 위쪽 여백을 더 준다.
const TOP_PADDING_RESULTS = 360;
const TOP_PADDING_DEFAULT = 120;

/** 지도에 그릴 선 하나 */
type MapLine = {
  key: string;
  coords: LatLng[];
  color: string;
  /** 일차 사이 이동처럼 점선으로 그릴 선 */
  dashed: boolean;
};

/** 지도에 표시할 장소 하나(전체 보기에서는 일차별 색과 일차 번호가 붙는다) */
type MapMarker = {
  key: string;
  place: Place;
  title: string;
  color?: string;
};

/** 좌표들이 너무 좁은 범위에 모여 있으면, 최소 범위를 보장하도록 가상의 점을 더한다. */
function withMinSpan(coords: LatLng[]): LatLng[] {
  const lats = coords.map((c) => c.latitude);
  const lngs = coords.map((c) => c.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const midLat = (minLat + maxLat) / 2;
  const midLng = (minLng + maxLng) / 2;

  const extra: LatLng[] = [];
  if (maxLat - minLat < MIN_SPAN) {
    extra.push(
      { latitude: midLat - MIN_SPAN / 2, longitude: midLng },
      { latitude: midLat + MIN_SPAN / 2, longitude: midLng },
    );
  }
  if (maxLng - minLng < MIN_SPAN) {
    extra.push(
      { latitude: midLat, longitude: midLng - MIN_SPAN / 2 },
      { latitude: midLat, longitude: midLng + MIN_SPAN / 2 },
    );
  }
  return [...coords, ...extra];
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const panelTotal = PANEL_HEIGHT + insets.bottom;

  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);

  const itinerary = useItinerary();
  const { days, places, routeData, overview, overviewData } = itinerary;
  const searchState = usePlaceSearch();
  const { results } = searchState;
  const storage = useTripStorage(itinerary);
  const dayActions = useDayActions(itinerary);

  const dayCounts = useMemo(() => days.map((day) => day.length), [days]);

  /** 좌표들이 한 화면에 들어오도록 맞춘다(과도한 확대 방지). */
  const fitTo = (coords: LatLng[], top: number) => {
    if (coords.length === 0) return;
    mapRef.current?.fitToCoordinates(withMinSpan(coords), {
      edgePadding: { top, right: 40, bottom: 40, left: 40 },
      animated: true,
    });
  };

  // ---------- 검색창 동작 ----------
  const handleSearch = () => {
    Keyboard.dismiss();
    searchState.search();
  };

  const handleSelectResult = (place: Place) => {
    Keyboard.dismiss();
    fitTo(
      [{ latitude: place.latitude, longitude: place.longitude }],
      TOP_PADDING_RESULTS,
    );
  };

  const handleAdd = (place: Place) => {
    itinerary.addPlace(place);
    searchState.reset();
    Keyboard.dismiss();
  };

  const handleCloseResults = () => {
    Keyboard.dismiss();
    searchState.clearResults();
  };

  // ---------- 지도 표시 ----------
  // 지금 일차의 구간(좌표 목록). 전체 보기에서는 쓰지 않는다.
  const dayLegs = useMemo(
    () =>
      routeData
        ? routeData.result.legs.map((l) => decodePolyline(l.encodedPolyline))
        : [],
    [routeData],
  );

  // 지도에 그릴 선: 전체 보기면 일차별 색 경로 + 일차 사이 점선, 아니면 지금 일차의 구간
  const lines = useMemo<MapLine[]>(() => {
    if (overview) {
      if (!overviewData) return [];
      const out: MapLine[] = [];
      for (const day of overviewData.days) {
        day.legs.forEach((leg, i) => {
          out.push({
            key: `day-${day.dayIndex}-${i}`,
            coords: decodePolyline(leg.encodedPolyline),
            color: dayColor(day.dayIndex),
            dashed: false,
          });
        });
      }
      overviewData.connectors.forEach((c, i) => {
        out.push({
          key: `connector-${i}`,
          coords: decodePolyline(c.leg.encodedPolyline),
          color: CONNECTOR_COLOR,
          dashed: true,
        });
      });
      return out;
    }
    return dayLegs.map((coords, i) => ({
      key: `leg-${i}`,
      coords,
      color: LEG_COLORS[i % LEG_COLORS.length],
      dashed: false,
    }));
  }, [overview, overviewData, dayLegs]);

  // 지도에 표시할 장소: 전체 보기면 모든 일차(일차별 색), 아니면 지금 일차
  const markers = useMemo<MapMarker[]>(() => {
    if (overview) {
      return days.flatMap((day, dayIndex) =>
        day.map((place, i) => ({
          key: `day-${dayIndex}-${place.placeId}`,
          place,
          title: `${dayIndex + 1}일차 ${i + 1}. ${place.name}`,
          color: dayColor(dayIndex),
        })),
      );
    }
    const stops: Place[] = routeData ? routeData.stops : places;
    return stops.map((place, i) => ({
      key: `sel-${place.placeId}`,
      place,
      title: `${i + 1}. ${place.name}`,
    }));
  }, [overview, days, routeData, places]);

  useEffect(() => {
    if (!mapReady) return;

    if (results.length > 0) {
      fitTo(
        results.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        TOP_PADDING_RESULTS,
      );
      return;
    }

    if (lines.length > 0) {
      fitTo(
        lines.flatMap((line) => line.coords),
        TOP_PADDING_DEFAULT,
      );
      return;
    }

    if (markers.length > 0) {
      fitTo(
        markers.map((m) => ({ latitude: m.place.latitude, longitude: m.place.longitude })),
        TOP_PADDING_DEFAULT,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, results, lines, markers]);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        mapPadding={{ top: 0, right: 0, bottom: panelTotal, left: 0 }}
        onMapReady={() => setMapReady(true)}
        onPress={Keyboard.dismiss}
        onPanDrag={Keyboard.dismiss}
        initialRegion={{
          latitude: 26.4,
          longitude: 127.8,
          latitudeDelta: 0.8,
          longitudeDelta: 0.8,
        }}
      >
        {lines.map((line) => (
          <Polyline
            key={line.key}
            coordinates={line.coords}
            strokeWidth={line.dashed ? 4 : 5}
            strokeColor={line.color}
            lineDashPattern={line.dashed ? [12, 10] : undefined}
          />
        ))}

        {markers.map((m) => (
          <Marker
            key={m.key}
            coordinate={{ latitude: m.place.latitude, longitude: m.place.longitude }}
            title={m.title}
            pinColor={m.color}
          />
        ))}

        {results
          .filter((p) => !itinerary.hasPlace(p.placeId))
          .map((p) => (
            <Marker
              key={`res-${p.placeId}`}
              coordinate={{ latitude: p.latitude, longitude: p.longitude }}
              title={p.name}
              pinColor="blue"
            />
          ))}
      </MapView>

      <SearchBar
        top={insets.top + 8}
        query={searchState.query}
        onChangeQuery={searchState.setQuery}
        onSubmit={handleSearch}
        results={results}
        searching={searchState.searching}
        error={searchState.error}
        searched={searchState.searched}
        isAdded={itinerary.hasPlace}
        onSelectResult={handleSelectResult}
        onAdd={handleAdd}
        onClose={handleCloseResults}
      />

      <PlacePanel
        height={panelTotal}
        bottomInset={insets.bottom}
        days={days}
        places={places}
        routeData={routeData}
        inSync={itinerary.inSync}
        overview={overview}
        overviewData={overviewData}
        loading={overview ? itinerary.overviewLoading : itinerary.loading}
        splitting={itinerary.splitting}
        error={overview ? itinerary.overviewError : itinerary.error}
        canOptimize={itinerary.canOptimize}
        tripTitle={itinerary.tripTitle}
        saving={storage.saving}
        dayCounts={dayCounts}
        activeDay={itinerary.activeDay}
        totalPlaces={itinerary.totalPlaces}
        onSelectDay={itinerary.selectDay}
        onSelectOverview={itinerary.showOverview}
        onAddDay={itinerary.addDay}
        onRemoveDay={dayActions.confirmRemoveDay}
        onSplit={dayActions.promptSplit}
        onMoveToDay={dayActions.promptMoveToDay}
        onOptimize={itinerary.optimizeOrder}
        onSave={storage.promptSave}
        onOpenList={storage.openList}
        onClear={dayActions.confirmClear}
        onMove={itinerary.movePlace}
        onRemove={itinerary.removePlace}
      />

      <TripListModal
        visible={storage.listOpen}
        onClose={storage.closeList}
        onSelect={storage.loadTrip}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
});