import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

import { BottomTabInset } from '@/constants/theme';

type LatLng = { latitude: number; longitude: number };
type Place = LatLng & { name: string };
type Leg = {
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string;
};
type RouteResult = {
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  optimizedOrder: number[];
  legs: Leg[];
};

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080';
const PANEL_HEIGHT = 250;
const TAB_SPACE = BottomTabInset + 24;
const PANEL_TOTAL_HEIGHT = PANEL_HEIGHT + TAB_SPACE;

const ORIGIN: Place = { name: '나하 공항', latitude: 26.2065, longitude: 127.646 };
const DESTINATION: Place = {
  name: '츄라우미 수족관',
  latitude: 26.6943,
  longitude: 127.8779,
};
const INTERMEDIATES: Place[] = [
  { name: '슈리성 공원', latitude: 26.217, longitude: 127.7195 },
  { name: '아메리칸 빌리지', latitude: 26.3158, longitude: 127.7567 },
  { name: '국제거리', latitude: 26.2147, longitude: 127.689 },
];

const LEG_COLORS = ['#1d4ed8', '#16a34a', '#ea580c', '#9333ea'];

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

export default function HomeScreen() {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/api/routes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: { latitude: ORIGIN.latitude, longitude: ORIGIN.longitude },
            destination: {
              latitude: DESTINATION.latitude,
              longitude: DESTINATION.longitude,
            },
            intermediates: INTERMEDIATES.map((p) => ({
              latitude: p.latitude,
              longitude: p.longitude,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.message ?? `서버 오류 (${res.status})`);
        }
        setRoute(data as RouteResult);
      } catch (e) {
        setError(e instanceof Error ? e.message : '알 수 없는 오류');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const decodedLegs = useMemo(
    () => (route ? route.legs.map((l) => decodePolyline(l.encodedPolyline)) : []),
    [route],
  );

  const stops: Place[] = useMemo(() => {
    if (!route) return [];
    const ordered = route.optimizedOrder.map((i) => INTERMEDIATES[i]);
    return [ORIGIN, ...ordered, DESTINATION];
  }, [route]);

  useEffect(() => {
    if (!mapReady || decodedLegs.length === 0) return;
    const all = decodedLegs.flat();
    if (all.length === 0) return;
    mapRef.current?.fitToCoordinates(all, {
      edgePadding: { top: 60, right: 40, bottom: 40, left: 40 },
      animated: true,
    });
  }, [mapReady, decodedLegs]);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        mapPadding={{ top: 0, right: 0, bottom: PANEL_TOTAL_HEIGHT, left: 0 }}
        onMapReady={() => setMapReady(true)}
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
        {stops.map((p, i) => (
          <Marker
            key={`stop-${i}`}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            title={`${i + 1}. ${p.name}`}
          />
        ))}
      </MapView>

      <View style={styles.panel}>
        {loading && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text style={styles.muted}>경로 계산 중...</Text>
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        {route && (
          <>
            <Text style={styles.total}>
              총 {formatKm(route.totalDistanceMeters)} ·{' '}
              {formatMinutes(route.totalDurationSeconds)}
            </Text>
            <ScrollView contentContainerStyle={styles.list}>
              {route.legs.map((leg, i) => (
                <View key={`row-${i}`} style={styles.row}>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: LEG_COLORS[i % LEG_COLORS.length] },
                    ]}
                  />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>
                      {stops[i]?.name} → {stops[i + 1]?.name}
                    </Text>
                    <Text style={styles.muted}>
                      {formatKm(leg.distanceMeters)} ·{' '}
                      {formatMinutes(leg.durationSeconds)}
                    </Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PANEL_TOTAL_HEIGHT,
    backgroundColor: 'white',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: TAB_SPACE,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  center: { alignItems: 'center', gap: 8, paddingTop: 20 },
  total: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  list: { paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, marginRight: 12 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  muted: { fontSize: 13, color: '#6b7280' },
  error: { color: '#dc2626', fontSize: 14 },
});