import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  fetchRoute,
  searchPlaces,
  type Place,
  type RouteResult,
} from '@/lib/api';

type LatLng = { latitude: number; longitude: number };
type RouteData = { result: RouteResult; stops: Place[] };

const PANEL_HEIGHT = 320;
const LEG_COLORS = ['#1d4ed8', '#16a34a', '#ea580c', '#9333ea'];
const MIN_PLACES_FOR_OPTIMIZE = 4; // 출발 + 경유 2개 이상 + 도착

function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

function formatMinutes(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)}km`;
}

function roleLabel(index: number, total: number): string {
  if (index === 0) return '출발';
  if (index === total - 1) return '도착';
  return `경유${index}`;
}

function buildStops(snapshot: Place[], result: RouteResult): Place[] {
  const middle = snapshot.slice(1, -1);
  const ordered = result.optimizedOrder
    .map((i) => middle[i])
    .filter((p): p is Place => p !== undefined);
  return [snapshot[0], ...ordered, snapshot[snapshot.length - 1]];
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const panelTotal = PANEL_HEIGHT + insets.bottom;

  const mapRef = useRef<MapView>(null);
  const inputRef = useRef<TextInput>(null);
  const requestId = useRef(0);
  const skipFetch = useRef(false);

  const [mapReady, setMapReady] = useState(false);

  // 담은 장소 (목록 순서 = 방문 순서)
  const [places, setPlaces] = useState<Place[]>([]);
  const [routeData, setRouteData] = useState<RouteData | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // 검색
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  // ---------- 키보드 ----------
  const dismissKeyboard = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
  };

  // ---------- 검색 ----------
  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    dismissKeyboard();
    setSearching(true);
    setSearchError(null);
    try {
      const found = await searchPlaces(q);
      setResults(found);
      setSearched(true);
    } catch (e) {
      setResults([]);
      setSearchError(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      setSearching(false);
    }
  };

  const closeResults = () => {
    dismissKeyboard();
    setResults([]);
    setSearched(false);
    setSearchError(null);
  };

  const focusPlace = (p: Place) => {
    dismissKeyboard();
    mapRef.current?.animateToRegion(
      {
        latitude: p.latitude,
        longitude: p.longitude,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      },
      400,
    );
  };

  // ---------- 장소 목록 조작 ----------
  const hasPlace = (placeId: string) => places.some((p) => p.placeId === placeId);

  const addPlace = (place: Place) => {
    setPlaces((prev) =>
      prev.some((p) => p.placeId === place.placeId) ? prev : [...prev, place],
    );
    setQuery('');
    setResults([]);
    setSearched(false);
    setSearchError(null);
    dismissKeyboard();
  };

  const removePlace = (placeId: string) => {
    setPlaces((prev) => prev.filter((p) => p.placeId !== placeId));
  };

  const movePlace = (index: number, direction: -1 | 1) => {
    setPlaces((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const clearPlaces = () => setPlaces([]);

  // ---------- 경로 계산 (목록 순서 그대로) ----------
  useEffect(() => {
    if (skipFetch.current) {
      skipFetch.current = false;
      return;
    }

    const id = ++requestId.current;
    setRouteData(null);
    setRouteError(null);

    if (places.length < 2) {
      setRouteLoading(false);
      return;
    }

    setRouteLoading(true);
    const snapshot = [...places];

    fetchRoute(snapshot, false)
      .then((result) => {
        if (id !== requestId.current) return;
        setRouteData({ result, stops: buildStops(snapshot, result) });
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setRouteError(e instanceof Error ? e.message : '알 수 없는 오류');
      })
      .finally(() => {
        if (id === requestId.current) setRouteLoading(false);
      });
  }, [places]);

  // ---------- 최적 순서 ----------
  const optimizeOrder = async () => {
    if (places.length < MIN_PLACES_FOR_OPTIMIZE) return;
    const id = ++requestId.current;
    const snapshot = [...places];

    setRouteLoading(true);
    setRouteError(null);
    try {
      const result = await fetchRoute(snapshot, true);
      if (id !== requestId.current) return;

      const newOrder = buildStops(snapshot, result);
      if (newOrder.length !== snapshot.length) {
        throw new Error('최적 순서를 계산하지 못했습니다.');
      }

      // 이미 받은 결과를 쓰므로 목록 변경으로 인한 재요청은 건너뛴다.
      skipFetch.current = true;
      setPlaces(newOrder);
      setRouteData({ result, stops: newOrder });
    } catch (e) {
      if (id !== requestId.current) return;
      setRouteError(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      if (id === requestId.current) setRouteLoading(false);
    }
  };

  // ---------- 지도 표시 ----------
  const decodedLegs = useMemo(
    () =>
      routeData
        ? routeData.result.legs.map((l) => decodePolyline(l.encodedPolyline))
        : [],
    [routeData],
  );

  const markers: Place[] = routeData ? routeData.stops : places;

  // 목록과 경로가 일치할 때만 구간 정보를 보여 준다.
  const inSync =
    routeData !== null &&
    routeData.stops.length === places.length &&
    routeData.stops.every((s, i) => s.placeId === places[i].placeId);

  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current;
    if (!map) return;

    if (results.length > 0) {
      map.fitToCoordinates(
        results.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        {
          edgePadding: { top: 360, right: 40, bottom: 40, left: 40 },
          animated: true,
        },
      );
      return;
    }

    if (decodedLegs.length > 0) {
      const all = decodedLegs.flat();
      if (all.length > 0) {
        map.fitToCoordinates(all, {
          edgePadding: { top: 120, right: 40, bottom: 40, left: 40 },
          animated: true,
        });
      }
      return;
    }

    if (places.length === 1) {
      map.animateToRegion(
        {
          latitude: places[0].latitude,
          longitude: places[0].longitude,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        },
        400,
      );
    } else if (places.length > 1) {
      map.fitToCoordinates(
        places.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        {
          edgePadding: { top: 120, right: 40, bottom: 40, left: 40 },
          animated: true,
        },
      );
    }
  }, [mapReady, results, decodedLegs, places]);

  const showDropdown =
    searching ||
    results.length > 0 ||
    searchError !== null ||
    (searched && results.length === 0);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        mapPadding={{ top: 0, right: 0, bottom: panelTotal, left: 0 }}
        onMapReady={() => setMapReady(true)}
        onPress={dismissKeyboard}
        onPanDrag={dismissKeyboard}
        initialRegion={{
          latitude: 26.4,
          longitude: 127.8,
          latitudeDelta: 0.8,
          longitudeDelta: 0.8,
        }}
      >
        {decodedLegs.map((coords, i) => (
          <Polyline
            key={`leg-${i}`}
            coordinates={coords}
            strokeWidth={5}
            strokeColor={LEG_COLORS[i % LEG_COLORS.length]}
          />
        ))}

        {markers.map((p, i) => (
          <Marker
            key={`sel-${p.placeId}`}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            title={`${i + 1}. ${p.name}`}
          />
        ))}

        {results
          .filter((p) => !hasPlace(p.placeId))
          .map((p) => (
            <Marker
              key={`res-${p.placeId}`}
              coordinate={{ latitude: p.latitude, longitude: p.longitude }}
              title={p.name}
              pinColor="blue"
            />
          ))}
      </MapView>

      {/* ===== 검색창 + 결과 ===== */}
      <View
        style={[styles.searchArea, { top: insets.top + 8 }]}
        pointerEvents="box-none"
      >
        <View style={styles.searchRow}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder="장소 검색 (예: 츄라우미 수족관)"
            placeholderTextColor="#9ca3af"
            returnKeyType="search"
            onSubmitEditing={runSearch}
            autoCorrect={false}
          />
          <Pressable style={styles.searchButton} onPress={runSearch}>
            <Text style={styles.searchButtonText}>검색</Text>
          </Pressable>
        </View>

        {showDropdown && (
          <View style={styles.dropdown}>
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownTitle}>검색 결과</Text>
              <Pressable onPress={closeResults} hitSlop={8}>
                <Text style={styles.link}>닫기</Text>
              </Pressable>
            </View>

            {searching && (
              <View style={styles.pad}>
                <ActivityIndicator />
              </View>
            )}

            {searchError && <Text style={styles.errorPad}>{searchError}</Text>}

            {!searching && !searchError && searched && results.length === 0 && (
              <Text style={styles.mutedPad}>검색 결과가 없습니다.</Text>
            )}

            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              style={styles.dropdownList}
            >
              {results.map((p) => {
                const added = hasPlace(p.placeId);
                return (
                  <Pressable
                    key={p.placeId}
                    style={styles.resultRow}
                    onPress={() => focusPlace(p)}
                  >
                    <View style={styles.resultText}>
                      <Text style={styles.resultName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.muted} numberOfLines={1}>
                        {p.address}
                      </Text>
                    </View>
                    <Pressable
                      style={[styles.addButton, added && styles.addButtonDone]}
                      onPress={() => addPlace(p)}
                      disabled={added}
                    >
                      <Text
                        style={[styles.addText, added && styles.addTextDone]}
                      >
                        {added ? '추가됨' : '추가'}
                      </Text>
                    </Pressable>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </View>

      {/* ===== 하단 패널 ===== */}
      <View
        style={[
          styles.panel,
          { height: panelTotal, paddingBottom: insets.bottom + 8 },
        ]}
      >
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>내 일정 ({places.length}곳)</Text>
          {routeLoading ? (
            <ActivityIndicator />
          ) : routeData ? (
            <Text style={styles.total}>
              {formatKm(routeData.result.totalDistanceMeters)} ·{' '}
              {formatMinutes(routeData.result.totalDurationSeconds)}
            </Text>
          ) : null}
        </View>

        <View style={styles.actionRow}>
          <Pressable
            style={[
              styles.actionButton,
              places.length < MIN_PLACES_FOR_OPTIMIZE && styles.actionDisabled,
            ]}
            onPress={optimizeOrder}
            disabled={places.length < MIN_PLACES_FOR_OPTIMIZE || routeLoading}
          >
            <Text style={styles.actionText}>최적 순서로 정렬</Text>
          </Pressable>
          <Pressable
            style={[
              styles.actionButtonOutline,
              places.length === 0 && styles.actionDisabled,
            ]}
            onPress={clearPlaces}
            disabled={places.length === 0}
          >
            <Text style={styles.actionOutlineText}>전체 삭제</Text>
          </Pressable>
        </View>

        {places.length >= 2 && places.length < MIN_PLACES_FOR_OPTIMIZE && (
          <Text style={styles.hint}>
            최적 순서 정렬은 장소가 4곳 이상일 때 사용할 수 있어요.
          </Text>
        )}

        {routeError && <Text style={styles.error}>{routeError}</Text>}

        {places.length === 0 ? (
          <Text style={styles.emptyText}>
            위 검색창에서 장소를 검색해 하나씩 담아 보세요.
          </Text>
        ) : (
          <ScrollView
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {places.map((p, i) => {
              const leg = inSync ? routeData?.result.legs[i] : undefined;
              const isLast = i === places.length - 1;
              const badgeColor = isLast
                ? '#6b7280'
                : LEG_COLORS[i % LEG_COLORS.length];
              return (
                <View key={p.placeId} style={styles.placeRow}>
                  <View style={[styles.badge, { backgroundColor: badgeColor }]}>
                    <Text style={styles.badgeText}>
                      {roleLabel(i, places.length)}
                    </Text>
                  </View>
                  <View style={styles.placeText}>
                    <Text style={styles.placeName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {leg
                        ? `다음 장소까지 ${formatKm(leg.distanceMeters)} · ${formatMinutes(leg.durationSeconds)}`
                        : p.address}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.iconButton}
                    onPress={() => movePlace(i, -1)}
                    disabled={i === 0}
                  >
                    <Text style={[styles.iconText, i === 0 && styles.disabled]}>
                      ▲
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.iconButton}
                    onPress={() => movePlace(i, 1)}
                    disabled={isLast}
                  >
                    <Text style={[styles.iconText, isLast && styles.disabled]}>
                      ▼
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.iconButton}
                    onPress={() => removePlace(p.placeId)}
                  >
                    <Text style={styles.removeText}>✕</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },

  // 검색
  searchArea: { position: 'absolute', left: 12, right: 12 },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  input: {
    flex: 1,
    height: 40,
    paddingHorizontal: 10,
    fontSize: 15,
    color: '#111827',
  },
  searchButton: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButtonText: { color: 'white', fontSize: 14, fontWeight: '600' },
  dropdown: {
    marginTop: 8,
    backgroundColor: 'white',
    borderRadius: 12,
    maxHeight: 280,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  dropdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  dropdownTitle: { fontSize: 14, fontWeight: '700' },
  dropdownList: { paddingHorizontal: 14 },
  link: { color: '#6b7280', fontSize: 13 },
  pad: { padding: 14 },
  mutedPad: { fontSize: 13, color: '#6b7280', padding: 14 },
  errorPad: { fontSize: 13, color: '#dc2626', padding: 14 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  resultText: { flex: 1, paddingRight: 10 },
  resultName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  addButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  addButtonDone: { backgroundColor: '#e5e7eb' },
  addText: { color: 'white', fontSize: 13, fontWeight: '600' },
  addTextDone: { color: '#6b7280' },

  // 패널
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'white',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 14,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  panelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  panelTitle: { fontSize: 17, fontWeight: '700' },
  total: { fontSize: 15, fontWeight: '700', color: '#1d4ed8' },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  actionText: { color: 'white', fontSize: 13, fontWeight: '600' },
  actionButtonOutline: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  actionOutlineText: { color: '#374151', fontSize: 13, fontWeight: '600' },
  actionDisabled: { opacity: 0.4 },
  hint: { fontSize: 12, color: '#6b7280', marginBottom: 4 },
  emptyText: { fontSize: 14, color: '#6b7280', paddingTop: 16 },
  list: { paddingBottom: 8 },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  badge: {
    minWidth: 44,
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 10,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: 'white' },
  placeText: { flex: 1, paddingRight: 6 },
  placeName: { fontSize: 15, fontWeight: '600' },
  iconButton: { paddingHorizontal: 8, paddingVertical: 6 },
  iconText: { fontSize: 14, color: '#374151' },
  disabled: { color: '#d1d5db' },
  removeText: { fontSize: 14, color: '#dc2626' },
  muted: { fontSize: 12, color: '#6b7280' },
  error: { color: '#dc2626', fontSize: 13, marginBottom: 4 },
});