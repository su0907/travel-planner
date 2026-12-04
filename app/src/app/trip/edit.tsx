import { useNavigation, useRouter } from 'expo-router';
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

import { DwellModal } from '@/components/dwell-modal';
import { PlacePanel, type PanelHeights, type PanelSnap } from '@/components/place-panel';
import { PlacePickerModal } from '@/components/place-picker-modal';
import { PlaceInfoCard } from '@/components/place-info-card';
import { PlaceSearchModal } from '@/components/place-search-modal';
import { SearchBar } from '@/components/search-bar';
import { TripSettingsModal, type TripSettings } from '@/components/trip-settings-modal';
import { useTrip } from '@/hooks/trip-context';
import { useDayActions } from '@/hooks/use-day-actions';
import { usePlaceSearch } from '@/hooks/use-place-search';
import { DEFAULT_DWELL_MINUTES, useScheduleCheck } from '@/hooks/use-schedule-check';
import { useTripStorage } from '@/hooks/use-trip-storage';
import { fetchPlaceDetails, type Place } from '@/lib/api';
import { POOL_DAY } from '@/lib/days';
import { regionFor } from '@/lib/cities';
import { dayColor } from '@/lib/overview';
import { decodePolyline, LEG_COLORS, type LatLng } from '@/lib/route';
import { DARK_MAP_STYLE } from '@/constants/map-style';
import { useColors, useThemeMode, type Colors } from '@/hooks/theme';

// 하단 패널의 단계별 높이(안전 영역 제외).
// 접힘: 손잡이와 요약 줄만 / 중간: 평소 / 펼침: 화면의 일부(아래 계산 참고)
const COLLAPSED_HEIGHT = 72;
const PANEL_HEIGHT = 400;
const EXPANDED_RATIO = 0.72;
// 위쪽의 뒤로 가기 줄 높이(안전 영역 제외). 검색창은 이 줄 아래에 놓인다.
const TOP_BAR_HEIGHT = 48;
// 펼쳤을 때도 위쪽 뒤로 가기 줄과 검색 버튼은 가리지 않도록 남겨 두는 높이(안전 영역 제외)
const SEARCH_BAR_SPACE = 64 + TOP_BAR_HEIGHT;

// 화면 맞춤 시 보장할 최소 범위(도). 약 0.03도 ≈ 3km. 값이 작을수록 더 확대된다.
const MIN_SPAN = 0.03;

// 지도를 맞출 때 위쪽(뒤로 가기 줄과 검색 버튼)을 피하는 여백
const TOP_PADDING_DEFAULT = 120 + TOP_BAR_HEIGHT;

/** 지도에서 누른 장소(또는 검색 결과에서 고른 장소). loading 은 주소를 가져오는 중이라는 뜻. */
type SelectedPlace = { place: Place; loading: boolean };

/** 지도 장소(POI)를 눌렀을 때 오는 이벤트에서 쓰는 부분 */
type PoiEvent = {
  nativeEvent: {
    placeId: string;
    name: string;
    coordinate: { latitude: number; longitude: number };
  };
};

/** 마커·장소를 누를 때 함께 오는 지도 탭을 무시할 시간(ms) */
const MAP_TAP_GUARD_MS = 400;

/** 지도에 그릴 선 하나 */
type MapLine = {
  key: string;
  coords: LatLng[];
  color: string;
};

/** 지도에 표시할 장소 하나(전체 보기에서는 일차별 색과 일차 번호가 붙는다) */
type MapMarker = {
  key: string;
  place: Place;
  title: string;
  color?: string;
};

// 지도에서 공항과 숙소를 구분하는 핀 색
const AIRPORT_COLOR = '#0f766e';
const LODGING_COLOR = '#7c3aed';

/** 좌표들이 너무 좁은 범위에 모여 있으면, 최소 범위를 보장하도록 가상의 점을 더한다. */
function withMinSpan(coords: LatLng[]): LatLng[] {
  const lats = coords.map((p) => p.latitude);
  const lngs = coords.map((p) => p.longitude);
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
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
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

  const { mode } = useThemeMode();
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);

  const itinerary = useTrip();
  const { days, places, routeData, overview, overviewData } = itinerary;
  const searchState = usePlaceSearch();
  const storage = useTripStorage(itinerary);

  // 저장하지 않은 변경이 있는 채로 나가려 하면(뒤로 가기 버튼, 스와이프) 한 번 물어본다.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  useEffect(() => {
    if (!itinerary.dirty) return;
    return navigation.addListener('beforeRemove', (event: any) => {
      event.preventDefault();
      Alert.alert('저장하지 않은 변경이 있어요', '지금 나가면 고친 내용이 사라져요.', [
        { text: '계속 편집', style: 'cancel' },
        { text: '저장하기', onPress: storage.promptSave },
        {
          text: '저장 안 하고 나가기',
          style: 'destructive',
          onPress: () => navigation.dispatch(event.data.action),
        },
      ]);
    });
  }, [navigation, itinerary.dirty, storage.promptSave]);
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
      // 방금 바꾼 설정은 아직 화면 상태에 반영되기 전이라 직접 넘긴다.
      void hours.check({
        startDate: settings.startDate,
        dayStartTime: settings.dayStartTime,
        arrivalTime: settings.arrivalTime,
        departureTime: settings.departureTime,
        arrivalBufferMinutes: settings.arrivalBufferMinutes,
        departureBufferMinutes: settings.departureBufferMinutes,
        airport: settings.airport,
        departureAirport: settings.departureAirport,
      });
    }
  };

  // 여행 기간을 정해 두었으면 일차 수는 기간이 정한다. 일수를 다시 묻지 않고 확인만 받는다.
  const handleSplit = () => {
    // 일차에 나눠 둔 장소가 없고 미배정에만 있다면 덮어쓸 것이 없으니 바로 나눈다(되돌리기는 있다).
    if (itinerary.startDate !== null && days.every((day) => day.length === 0)) {
      void itinerary.splitIntoDays(itinerary.dayCount);
      return;
    }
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

  // 체류 시간을 고치는 장소(placeId). 장소는 지금 일정에서 찾아 쓴다.
  const [dwellPlaceId, setDwellPlaceId] = useState<string | null>(null);
  const dwellPlace = useMemo(
    () => (dwellPlaceId === null ? undefined : days.flat().find((p) => p.placeId === dwellPlaceId)),
    [days, dwellPlaceId],
  );

  // 이 일차 밤의 숙소. 마지막 날과 전체 보기에서는 쓰지 않는다(마지막 날은 공항으로 간다).
  const [lodgingPickerOpen, setLodgingPickerOpen] = useState(false);
  const lodging = itinerary.lodgings[itinerary.activeDay] ?? null;
  const showLodging =
    !overview &&
    !itinerary.inPool &&
    itinerary.dayCount > 1 &&
    itinerary.activeDay < itinerary.dayCount - 1;

  const handleCloseSettings = () => {
    checkAfterSettings.current = false;
    setSettingsOpen(false);
  };

  const dayCounts = useMemo(() => days.map((day) => day.length), [days]);

  // ---------- 장소 검색 화면과 지도에서 고른 장소 ----------
  const [searchOpen, setSearchOpen] = useState(false);
  const [selected, setSelected] = useState<SelectedPlace | null>(null);
  const selectRequest = useRef(0);
  const mapTapGuard = useRef(0);

  /** 담는 곳 안내 글자. 일차가 하나뿐이면 일차 번호를 말하지 않는다. */
  // 일차가 여러 개면 새 장소는 일차를 정하지 않고 "전체"(미배정)에 쌓인다. 자동 배분이나 ⇄ 로 일차에 나눈다.
  const targetLabel = itinerary.dayCount > 1 ? '전체' : '일정';

  /** 장소를 골라 정보 카드를 띄운다. 주소를 모르면(fetchAddress) 서버에서 가져와 채운다. */
  const selectPlace = (place: Place, fetchAddress: boolean) => {
    const id = ++selectRequest.current;
    setSelected({ place, loading: fetchAddress });
    collapsePanel();
    if (!fetchAddress) return;

    fetchPlaceDetails(place.placeId)
      .then((detail) => {
        if (id !== selectRequest.current) return;
        setSelected({
          place: { ...place, name: detail.name || place.name, address: detail.address || '' },
          loading: false,
        });
      })
      .catch(() => {
        if (id !== selectRequest.current) return;
        setSelected({ place, loading: false });
      });
  };

  const dismissSelected = () => {
    selectRequest.current += 1;
    setSelected(null);
  };

  const handlePoiClick = (event: PoiEvent) => {
    const { placeId, name, coordinate } = event.nativeEvent;
    mapTapGuard.current = Date.now();
    Keyboard.dismiss();

    // 이미 일정에 담은 장소면 담아 둔 정보를 그대로 쓴다.
    const existing = days.flat().find((p) => p.placeId === placeId);
    if (existing) {
      selectPlace(existing, false);
      return;
    }
    selectPlace(
      {
        placeId,
        name,
        address: '',
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
      },
      true,
    );
  };

  const handleMapPress = () => {
    // 마커나 장소를 누를 때 지도 탭 이벤트가 같이 올 수 있어 잠깐 무시한다.
    if (Date.now() - mapTapGuard.current < MAP_TAP_GUARD_MS) return;
    Keyboard.dismiss();
    if (selected) {
      dismissSelected();
      return;
    }
    collapsePanel();
  };

  const selectedDay = selected
    ? days.findIndex((day) => day.some((p) => p.placeId === selected.place.placeId))
    : -1;

  // 검색 화면: 결과 줄을 누르면 화면을 닫고 지도에서 그 장소를 보여 준다.
  const handleShowOnMap = (place: Place) => {
    Keyboard.dismiss();
    setSearchOpen(false);
    selectPlace(place, false);
    // 검색 화면이 내려가는 동안 기다렸다가 그 장소로 지도를 맞춘다.
    setTimeout(() => {
      fitTo([{ latitude: place.latitude, longitude: place.longitude }], TOP_PADDING_DEFAULT);
    }, 350);
  };

  // 일차 나누기가 시작되면 결과를 볼 수 있게 패널을 올린다.
  useEffect(() => {
    if (itinerary.splitting) {
      setSnap((current) => (current === 'collapsed' ? 'mid' : current));
    }
  }, [itinerary.splitting]);

  /** 좌표들이 한 화면에 들어오도록 맞춘다(과도한 확대 방지). */
  const fitTo = (coords: LatLng[], top: number) => {
    if (coords.length === 0) return;
    mapRef.current?.fitToCoordinates(withMinSpan(coords), {
      edgePadding: { top, right: 40, bottom: 40, left: 40 },
      animated: true,
    });
  };

  // ---------- 검색 화면 동작 ----------
  const handleSearch = () => {
    Keyboard.dismiss();
    searchState.search();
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

  // 지도에 그릴 선: 전체 보기면 일차별 색 경로(일차 사이는 잇지 않는다), 아니면 지금 일차의 구간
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
          });
        });
      }
      return out;
    }
    return dayLegs.map((coords, i) => ({
      key: `leg-${i}`,
      coords,
      color: LEG_COLORS[i % LEG_COLORS.length],
    }));
  }, [overview, overviewData, dayLegs]);

  // 지도에 표시할 장소: 전체 보기면 모든 일차(일차별 색), 아니면 지금 일차
  const markers = useMemo<MapMarker[]>(() => {
    if (overview) {
      const dayMarkers = days.flatMap((day, dayIndex) =>
        day.map((place, i) => ({
          key: `day-${dayIndex}-${place.placeId}`,
          place,
          title: `${dayIndex + 1}일차 ${i + 1}. ${place.name}`,
          color: dayColor(dayIndex),
        })),
      );
      const poolMarkers = itinerary.pool.map((place) => ({
        key: `pool-${place.placeId}`,
        place,
        title: `미배정 · ${place.name}`,
        color: 'gray',
      }));
      return [...dayMarkers, ...poolMarkers];
    }
    const stops: Place[] = routeData ? routeData.stops : places;
    return stops.map((place, i) => ({
      key: `sel-${place.placeId}`,
      place,
      title: `${i + 1}. ${place.name}`,
    }));
  }, [overview, days, itinerary.pool, routeData, places]);

  // 공항과 숙소 핀. 같은 곳은 한 번만 그린다.
  const anchorMarkers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = [];
    const seen = new Set<string>();
    const add = (place: Place | null, label: string, color: string) => {
      if (!place || seen.has(place.placeId)) return;
      seen.add(place.placeId);
      out.push({ key: `anchor-${place.placeId}`, place, title: `${label} · ${place.name}`, color });
    };
    add(itinerary.airport, itinerary.departureAirport ? '도착 공항' : '공항', AIRPORT_COLOR);
    add(itinerary.departureAirport, '출발 공항', AIRPORT_COLOR);
    itinerary.lodgings.forEach((p) => add(p, '숙소', LODGING_COLOR));
    return out;
  }, [itinerary.airport, itinerary.departureAirport, itinerary.lodgings]);

  useEffect(() => {
    if (!mapReady) return;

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
  }, [mapReady, lines, markers]);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        userInterfaceStyle={mode}
        customMapStyle={mode === 'dark' ? DARK_MAP_STYLE : undefined}
        mapPadding={{ top: 0, right: 0, bottom: Math.min(heights[snap], heights.mid), left: 0 }}
        onMapReady={() => setMapReady(true)}
        onPress={handleMapPress}
        onPoiClick={handlePoiClick}
        onPanDrag={Keyboard.dismiss}
        initialRegion={regionFor(itinerary.destination)}
      >
        {lines.map((line) => (
          <Polyline
            key={line.key}
            coordinates={line.coords}
            strokeWidth={5}
            strokeColor={line.color}
          />
        ))}

        {[...markers, ...anchorMarkers].map((m) => (
          <Marker
            key={m.key}
            coordinate={{ latitude: m.place.latitude, longitude: m.place.longitude }}
            title={m.title}
            pinColor={m.color}
            onPress={() => {
              mapTapGuard.current = Date.now();
              selectPlace(m.place, false);
            }}
          />
        ))}

        {selected && !itinerary.hasPlace(selected.place.placeId) && (
          <Marker
            key={`selected-${selected.place.placeId}`}
            coordinate={{
              latitude: selected.place.latitude,
              longitude: selected.place.longitude,
            }}
            title={selected.place.name}
            pinColor="blue"
          />
        )}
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

      <SearchBar top={insets.top + TOP_BAR_HEIGHT + 8} onPress={() => setSearchOpen(true)} />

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
        poolCount={itinerary.poolCount}
        inPool={itinerary.inPool}
        onSelectPool={() => {
          itinerary.selectDay(POOL_DAY);
          revealPanel();
        }}
        canUndoSplit={itinerary.canUndoSplit}
        onUndoSplit={itinerary.undoSplit}
        splitNotes={itinerary.splitNotes}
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
          void itinerary.previewOrder();
        }}
        preview={itinerary.preview}
        onApplyPreview={itinerary.applyPreview}
        onCancelPreview={itinerary.cancelPreview}
        canUndo={itinerary.canUndo}
        onUndo={itinerary.undoOrder}
        pins={itinerary.pins}
        onPin={dayActions.promptPin}
        onSave={storage.promptSave}
        onClear={dayActions.confirmClear}
        onMove={itinerary.movePlace}
        onRemove={itinerary.removePlace}
        onEditDwell={setDwellPlaceId}
        showLodging={showLodging}
        lodgingName={lodging?.name ?? null}
        onEditLodging={() => setLodgingPickerOpen(true)}
      />

      {selected && snap !== 'expanded' && (
        <PlaceInfoCard
          place={selected.place}
          loading={selected.loading}
          bottom={heights[snap] + 12}
          addLabel={`${targetLabel}에 추가`}
          addedLabel={selectedDay >= 0 ? (days.length > 1 ? `${selectedDay + 1}일차에 담음` : '담음') : null}
          onAdd={() => itinerary.addPlace(selected.place)}
          onClose={dismissSelected}
        />
      )}

      <PlaceSearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        query={searchState.query}
        onChangeQuery={searchState.setQuery}
        onSubmit={handleSearch}
        onClear={searchState.reset}
        results={searchState.results}
        searching={searchState.searching}
        error={searchState.error}
        searched={searchState.searched}
        isAdded={itinerary.hasPlace}
        onAdd={itinerary.addPlace}
        onShowOnMap={handleShowOnMap}
        targetLabel={targetLabel}
        destination={itinerary.destination}
        recent={searchState.recent}
        onSearchFor={searchState.searchFor}
        onRemoveRecent={searchState.removeRecent}
        onClearRecent={searchState.clearRecent}
      />

      <PlacePickerModal
        visible={lodgingPickerOpen}
        title={`${Math.max(itinerary.activeDay, 0) + 1}일차 밤 숙소`}
        help="같은 숙소에 계속 묵는다면 한 번만 고르면 뒤 일차에도 적용돼요. 다음 날 아침에는 이 숙소에서 첫 장소까지 이동 시간이 반영돼요."
        defaultQuery={`${itinerary.destination ?? ''} 호텔`.trim()}
        currentName={lodging?.name ?? null}
        onClose={() => setLodgingPickerOpen(false)}
        onPick={(place) => {
          itinerary.setLodging(itinerary.activeDay, place);
          setLodgingPickerOpen(false);
        }}
        onClear={() => {
          itinerary.setLodging(itinerary.activeDay, null);
          setLodgingPickerOpen(false);
        }}
      />

      <DwellModal
        visible={dwellPlace !== undefined}
        placeName={dwellPlace?.name ?? ''}
        minutes={dwellPlace?.dwellMinutes ?? DEFAULT_DWELL_MINUTES}
        defaultMinutes={DEFAULT_DWELL_MINUTES}
        onClose={() => setDwellPlaceId(null)}
        onSave={(minutes) => {
          if (dwellPlaceId !== null) itinerary.setDwell(dwellPlaceId, minutes);
          setDwellPlaceId(null);
        }}
      />

      <TripSettingsModal
        visible={settingsOpen}
        startDate={itinerary.startDate}
        dayCount={itinerary.dayCount}
        arrivalTime={itinerary.arrivalTime}
        departureTime={itinerary.departureTime}
        dayStartTime={itinerary.dayStartTime}
        arrivalBufferMinutes={itinerary.arrivalBufferMinutes}
        departureBufferMinutes={itinerary.departureBufferMinutes}
        airport={itinerary.airport}
        departureAirport={itinerary.departureAirport}
        destination={itinerary.destination}
        askedForCheck={checkAfterSettings.current}
        onClose={handleCloseSettings}
        onSave={handleSaveSettings}
      />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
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
    backgroundColor: c.bg,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  backText: { fontSize: 15, fontWeight: '700', color: c.text },
  topTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: c.text,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowRadius: 4,
  },
});

