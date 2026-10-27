import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';

type LatLng = { latitude: number; longitude: number };
type Place = LatLng & { name: string };
type Leg = { distanceMeters: number; durationSeconds: number; encodedPolyline: string | null };
type RouteResult = {
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  optimizedOrder: number[];
  legs: Leg[];
};

// 테스트용 고정 장소 (장소 검색 기능 구현 후 사용자가 고른 장소로 대체)
const ORIGIN: Place = { name: '나하 공항', latitude: 26.2065, longitude: 127.646 };
const DESTINATION: Place = { name: '츄라우미 수족관', latitude: 26.6943, longitude: 127.8779 };
const INTERMEDIATES: Place[] = [
  { name: '슈리성 공원', latitude: 26.217, longitude: 127.7195 },
  { name: '아메리칸 빌리지', latitude: 26.3158, longitude: 127.7567 },
  { name: '국제거리', latitude: 26.2147, longitude: 127.689 },
];

const LEG_COLORS = ['#1d4ed8', '#16a34a', '#ea580c', '#9333ea'];

const toWaypoint = (place: Place) => ({
  latitude: place.latitude,
  longitude: place.longitude,
});

/** Google 인코딩 폴리라인을 좌표 배열로 변환 */
function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    result = 0;
    shift = 0;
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
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}시간 ${minutes}분` : `${minutes}분`;
}

function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)}km`;
}

export default function HomeScreen() {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 서버에 경로 요청
  useEffect(() => {
    let cancelled = false;

    async function loadRoute() {
      try {
        const response = await fetch(`${API_URL}/api/routes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: toWaypoint(ORIGIN),
            destination: toWaypoint(DESTINATION),
            intermediates: INTERMEDIATES.map(toWaypoint),
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.message ?? `서버 오류 (${response.status})`);
        }
        if (!cancelled) setRoute(data as RouteResult);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : '알 수 없는 오류가 발생했습니다.');
        }
      }
    }

    loadRoute();
    return () => {
      cancelled = true;
    };
  }, []);

  // 구간별 좌표 디코딩
  const legs = useMemo(
    () =>
      route
        ? route.legs.map((leg) => ({
            ...leg,
            points: leg.encodedPolyline ? decodePolyline(leg.encodedPolyline) : [],
          }))
        : [],
    [route],
  );

  // 최적 순서로 정렬한 방문 장소
  const stops = useMemo(
    () =>
      route
        ? [ORIGIN, ...route.optimizedOrder.map((i) => INTERMEDIATES[i]), DESTINATION]
        : [],
    [route],
  );

  // 경로 전체가 보이도록 지도 이동
  useEffect(() => {
    if (!mapReady || legs.length === 0) return;
    const allPoints = legs.flatMap((leg) => leg.points);
    if (allPoints.length === 0) return;
    mapRef.current?.fitToCoordinates(allPoints, {
      edgePadding: { top: 60, right: 40, bottom: 40, left: 40 },
      animated: true,
    });
  }, [mapReady, legs]);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={{
          latitude: 26.4,
          longitude: 127.75,
          latitudeDelta: 0.8,
          longitudeDelta: 0.8,
        }}
        onMapReady={() => setMapReady(true)}
      >
        {legs.map((leg, index) => (
          <Polyline
            key={`leg-${index}`}
            coordinates={leg.points}
            strokeColor={LEG_COLORS[index % LEG_COLORS.length]}
            strokeWidth={5}
          />
        ))}

        {stops.map((stop, index) => (
          <Marker
            key={`stop-${index}`}
            coordinate={{ latitude: stop.latitude, longitude: stop.longitude }}
            title={stop.name}
          >
            <View style={styles.marker}>
              <Text style={styles.markerText}>{index + 1}</Text>
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={styles.panel}>
        {error ? (
          <View>
            <Text style={styles.errorTitle}>경로를 불러오지 못했습니다</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Text style={styles.errorText}>
              서버 실행, 맥 IP 설정(.env), 같은 와이파이 연결을 확인해 주세요.
            </Text>
          </View>
        ) : !route ? (
          <View style={styles.loading}>
            <ActivityIndicator />
            <Text style={styles.loadingText}>서버에서 경로를 가져오는 중...</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.panelContent}>
            <Text style={styles.total}>
              총 {formatKm(route.totalDistanceMeters)} · {formatMinutes(route.totalDurationSeconds)}
            </Text>
            {route.legs.map((leg, index) => (
              <View key={`row-${index}`} style={styles.row}>
                <View
                  style={[
                    styles.colorDot,
                    { backgroundColor: LEG_COLORS[index % LEG_COLORS.length] },
                  ]}
                />
                <Text style={styles.rowName} numberOfLines={1}>
                  {stops[index]?.name} → {stops[index + 1]?.name}
                </Text>
                <Text style={styles.rowInfo}>
                  {formatKm(leg.distanceMeters)} · {formatMinutes(leg.durationSeconds)}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  map: { flex: 1 },
  marker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#111827',
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  panel: {
    height: 250,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  panelContent: { paddingBottom: 110 },
  total: { fontSize: 18, fontWeight: '700', marginBottom: 10, color: '#111827' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  colorDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  rowName: { flex: 1, fontSize: 14, color: '#374151' },
  rowInfo: { fontSize: 14, color: '#6b7280', marginLeft: 8 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 14, color: '#6b7280' },
  errorTitle: { fontSize: 16, fontWeight: '700', color: '#b91c1c', marginBottom: 6 },
  errorText: { fontSize: 13, color: '#4b5563', marginBottom: 4 },
});