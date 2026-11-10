import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlacePanel, type PanelHeights, type PanelSnap } from '@/components/place-panel';
import { SearchBar } from '@/components/search-bar';
import { TripListModal } from '@/components/trip-list-modal';
import { TripSettingsModal, type TripSettings } from '@/components/trip-settings-modal';
import { useTrip } from '@/hooks/trip-context';
import { useDayActions } from '@/hooks/use-day-actions';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { useScheduleCheck } from '@/hooks/use-schedule-check';
import { useTripStorage } from '@/hooks/use-trip-storage';
import type { Place } from '@/lib/api';
import { regionFor } from '@/lib/cities';
import { CONNECTOR_COLOR, dayColor } from '@/lib/overview';
import { decodePolyline, LEG_COLORS, type LatLng } from '@/lib/route';

// 하단 패널의 단계별 높이(안전 영역 제외).
// 접힘: 손잡이와 요약 줄만 / 중간: 평소 / 펼침: 화면의 일부(아래 계산 참고)
const COLLAPSED_HEIGHT = 72;
const PANEL_HEIGHT = 400;
const EXPANDED_RATIO = 0.72;
// 위쪽의 뒤로 가기 줄 높이(안전 영역 제외). 검색창은 이 줄 아래에 놓인다.
const TOP_BAR_HEIGHT = 48;
// 펼쳤을 때도 위쪽 뒤로 가기 줄과 검색창은 가리지 않도록 남겨 두는 높이(안전 영역 제외)
const SEARCH_BAR_SPACE = 130 + TOP_BAR_HEIGHT;

// 화면 맞춤 시 보장할 최소 범위(도). 약 0.03도 ≈ 3km. 값이 작을수록 더 확대된다.
const MIN_SPAN = 0.03;

// 검색 결과 목록이 위쪽을 가리므로, 결과를 맞출 때는 위쪽 여백을 더 준다.
const TOP_PADDING_RESULTS = 360 + TOP_BAR_HEIGHT;
const TOP_PADDING_DEFAULT = 120 + TOP_BAR_HEIGHT;

/** 지도에 그릴 선 하나 */
type MapLine = {
  key: string;
  coords: LatLng[];
  color: string;
  /** 일차 사이 이동처럼 눈에 띄어야 하는 선: 아래에 흰 테두리를 깔고 더 굵게 그린다. */
  emphasized: boolean;
};

/** 선 위에 띄우는 작은 글자 표시(일차 사이 이동 구간의 "1→2일차") */
type MapLabel = {
  key: string;
  coordinate: LatLng;
  text: string;
};

/** 지도에 표시할 장소 하나(전체 보기에서는 일차별 색과 일차 번호가 붙는다) */
type MapMarker = {
  key: string;
  place: Place;
  title: string;
  color?: string;
};

/** 선을 따라 전체 길이의 절반쯤 되는 지점(선 한가운데). */
function midpointOf(coords: LatLng[]): LatLng | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) return coords[0];

  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dLat = coords[i].latitude - coords[i - 1].latitude;
    const dLng = coords[i].longitude - coords[i - 1].longitude;
    const d = Math.sqrt(dLat * dLat + dLng * dLng);
    lengths.push(d);
    total += d;
  }

  let remaining = total / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] === 0 ? 0 : Math.min(1, remaining / lengths[i]);
      return {
        latitude: coords[i].latitude + (coords[i + 1].latitude - coords[i].latitude) * t,
        longitude: coords[i].longitude + (coords[i + 1].longitude - coords[i].longitude) * t,
      };
    }
    remaining -= lengths[i];
  }
  return coords[coords.length - 1];
}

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
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();

  const [snap, setSnap] = useState<PanelSnap>('mid');
  const heights = useMemo<PanelHeights>(() => {
    const collapsed = COLLAPSED_HEIGHT + insets.bottom;
    const mid = PANEL_HEIGHT + insets.bottom;
    const roomy = Math.round(windowHeight * EXPANDED_RATIO);
    const limit = windowHeight - insets.top - SEARCH_BAR_SPACE;
    // 아무리 작은 화면이어도 중간보다는 낮아지지 않게 한다.
    const expanded = Math.max(mid, Math.min(roomy, limit));
    return { collapsed, mid, expanded };
  }, [insets.bottom, insets.top, windowHeight]);

  /** 접혀 있으면 중간으로 올린다. 이미 펼쳐져 있으면 그대로 둔다. */
  const revealPanel = () => setSnap((current) => (current === 'collapsed' ? 'mid' : current));
  /** 지도를 보려는 동작이면 내려서 지도를 넓게 보여 준다. */
  const collapsePanel = () => setSnap('collapsed');

  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);

  const itinerary = useTrip();
  const { days, places, routeData, overview, overviewData } = itinerary;
  const searchState = usePlaceSearch();
  const { results } = searchState;
  const storage = useTripStorage(itinerary);
  const dayActions = useDayActions(itinerary);
  const hours = useScheduleCheck(days, itinerary.startDate, itinerary.dayStartTime);

  // 여행 설정 창. 영업시간 확인을 하려는데 날짜가 없어서 열렸으면, 저장하자마자 확인한다.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const checkAfterSettings = useRef(false);

  const handleCheckHours = () => {
    revealPanel();
    if (itinerary.startDate === null) {
      checkAfterSettings.current = true;
      setSettingsOpen(true);
      return;
    }
    void hours.check();
  };

  const handleSaveSettings = (settings: TripSettings) => {
    const moved = itinerary.applyTripSettings(settings);
    setSettingsOpen(false);
    if (moved > 0) {
      Alert.alert(
        '일차를 줄였어요',
        `없어지는 일차의 ${moved}곳을 마지막 일차에 합쳤어요. 필요하면 일차 나누기로 다시 나눠 보세요.`,
      );
    }
    if (checkAfterSettings.current) {
      checkAfterSettings.current = false;
      void hours.check({ startDate: settings.startDate, dayStartTime: settings.dayStartTime });
    }
  };

  // 여행 기간을 정해 두었으면 일차 수는 기간이 정한다. 일수를 다시 묻지 않고 확인만 받는다.
  const handleSplit = () => {
    if (itinerary.startDate === null) {
      dayActions.promptSplit();
      return;
    }
    const dayCount = itinerary.dayCount;
    Alert.alert(
      '일차 나누기',
      `여행 기간(${dayCount}일)에 맞춰 장소를 ${dayCount}개 일차로 나눌까요? 지금의 일차 구성은 바뀌어요.`,
      [
        { text: '취소', style: 'cancel' },
        { text: '나누기', onPress: () => void itinerary.splitIntoDays(dayCount) },
      ],
    );
  };

  const handleCloseSettings = () => {
    checkAfterSettings.current = false;
    setSettingsOpen(false);
  };

  const dayCounts = useMemo(() => days.map((day) => day.length), [days]);

  // 일차 나누기가 시작되면 결과를 볼 수 있게 패널을 올린다.
  useEffect(() => {
    if (itinerary.splitting) {
      setSnap((current) => (current === 'collapsed' ? 'mid' : current));
    }
  }, [itinerary.splitting]);

  // 검색 결과 목록이 위쪽에 뜨므로, 패널이 펼쳐져 있으면 중간으로 내려 겹치지 않게 한다.
  useEffect(() => {
    if (results.length > 0) {
      setSnap((current) => (current === 'expanded' ? 'mid' : current));
    }
  }, [results]);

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

  // 지도에 그릴 선: 전체 보기면 일차별 색 경로 + 일차 사이 이동 선, 아니면 지금 일차의 구간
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
            emphasized: false,
          });
        });
      }
      overviewData.connectors.forEach((c, i) => {
        out.push({
          key: `connector-${i}`,
          coords: decodePolyline(c.leg.encodedPolyline),
          color: CONNECTOR_COLOR,
          emphasized: true,
        });
      });
      return out;
    }
    return dayLegs.map((coords, i) => ({
      key: `leg-${i}`,
      coords,
      color: LEG_COLORS[i % LEG_COLORS.length],
      emphasized: false,
    }));
  }, [overview, overviewData, dayLegs]);

  // 일차 사이 이동 구간 한가운데에 "1→2일차" 표시를 붙인다(전체 보기에서만).
  const connectorLabels = useMemo<MapLabel[]>(() => {
    if (!overview || !overviewData) return [];
    const out: MapLabel[] = [];
    overviewData.connectors.forEach((c, i) => {
      const middle = midpointOf(decodePolyline(c.leg.encodedPolyline));
      if (middle) {
        out.push({
          key: `connector-label-${i}`,
          coordinate: middle,
          text: `${c.fromDay + 1}→${c.toDay + 1}일차`,
        });
      }
    });
    return out;
  }, [overview, overviewData]);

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
        mapPadding={{ top: 0, right: 0, bottom: Math.min(heights[snap], heights.mid), left: 0 }}
        onMapReady={() => setMapReady(true)}
        onPress={() => {
          Keyboard.dismiss();
          collapsePanel();
        }}
        onPanDrag={Keyboard.dismiss}
        initialRegion={regionFor(itinerary.destination)}
      >
        {/* 일차 사이 이동 선은 흰 테두리 선을 먼저 깔고 그 위에 진한 선을 그려서 지도 위에서 눈에 띄게 한다. */}
        {lines
          .filter((line) => line.emphasized)
          .map((line) => (
            <Polyline
              key={`${line.key}-casing`}
              coordinates={line.coords}
              strokeWidth={11}
              strokeColor="white"
            />
          ))}

        {lines.map((line) => (
          <Polyline
            key={line.key}
            coordinates={line.coords}
            strokeWidth={line.emphasized ? 6 : 5}
            strokeColor={line.color}
          />
        ))}

        {connectorLabels.map((label) => (
          <Marker key={label.key} coordinate={label.coordinate} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={styles.connectorLabel}>
              <Text style={styles.connectorLabelText}>{label.text}</Text>
            </View>
          </Marker>
        ))}

        {markers.map((m) => (
          <Marker
            key={m.key}
            coordinate={{ latitude: m.place.latitude, longitude: m.place.longitude }}
            title={m.title}
            pinColor={m.color}
            onPress={collapsePanel}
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

      {/* 뒤로 가기와 여행 제목. 검색창은 이 줄 아래에 놓인다. */}
      <View style={[styles.topBar, { top: insets.top + 6 }]}>
        <Pressable style={styles.backButton} onPress={() => router.back()} hitSlop={8}>
          <Text style={styles.backText}>‹ 뒤로</Text>
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {itinerary.tripTitle ?? itinerary.destination ?? '새 여행'}
        </Text>
      </View>

      <SearchBar
        top={insets.top + TOP_BAR_HEIGHT + 8}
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
        snap={snap}
        heights={heights}
        onSnapChange={setSnap}
        bottomInset={insets.bottom}
        hours={hours}
        onCheckHours={handleCheckHours}
        startDate={itinerary.startDate}
        arrivalTime={itinerary.arrivalTime}
        departureTime={itinerary.departureTime}
        dayStartTime={itinerary.dayStartTime}
        onOpenSettings={() => setSettingsOpen(true)}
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
        onSelectOverview={() => {
          itinerary.showOverview();
          revealPanel();
        }}
        onAddDay={itinerary.addDay}
        onRemoveDay={dayActions.confirmRemoveDay}
        onSplit={handleSplit}
        onMoveToDay={dayActions.promptMoveToDay}
        onOptimize={() => {
          revealPanel();
          itinerary.optimizeOrder();
        }}
        onSave={storage.promptSave}
        onOpenList={storage.openList}
        onClear={dayActions.confirmClear}
        onMove={itinerary.movePlace}
        onRemove={itinerary.removePlace}
      />

      <TripSettingsModal
        visible={settingsOpen}
        startDate={itinerary.startDate}
        dayCount={itinerary.dayCount}
        arrivalTime={itinerary.arrivalTime}
        departureTime={itinerary.departureTime}
        dayStartTime={itinerary.dayStartTime}
        askedForCheck={checkAfterSettings.current}
        onClose={handleCloseSettings}
        onSave={handleSaveSettings}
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
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'white',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  backText: { fontSize: 15, fontWeight: '700', color: '#111827' },
  topTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: '#111827',
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowRadius: 4,
  },
  connectorLabel: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: CONNECTOR_COLOR,
    borderWidth: 2,
    borderColor: 'white',
  },
  connectorLabelText: { color: 'white', fontSize: 12, fontWeight: '700' },
});