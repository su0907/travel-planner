import { useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import driveResult from '../data/drive-result.json';

type LatLng = { latitude: number; longitude: number };

// drive.json의 intermediates 순서와 같아야 합니다.
const ORIGIN_NAME = '나하 공항';
const INTERMEDIATE_NAMES = ['슈리성 공원', '아메리칸 빌리지', '국제거리'];
const DESTINATION_NAME = '츄라우미 수족관';
const LEG_COLORS = ['#1d4ed8', '#16a34a', '#ea580c', '#9333ea'];

// Google 인코딩 폴리라인을 좌표 배열로 변환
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
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

const route = driveResult.routes[0];
const order: number[] = route.optimizedIntermediateWaypointIndex;
const stopNames = [
  ORIGIN_NAME,
  ...order.map((i) => INTERMEDIATE_NAMES[i]),
  DESTINATION_NAME,
];

const legs = route.legs.map((leg) => ({
  points: decodePolyline(leg.polyline.encodedPolyline),
  seconds: parseInt(leg.duration, 10),
  meters: leg.distanceMeters,
}));

// 각 구간의 시작점과 마지막 구간의 끝점을 정차 위치로 사용
const stopCoords: LatLng[] = [
  legs[0].points[0],
  ...legs.map((leg) => leg.points[leg.points.length - 1]),
];

const allPoints: LatLng[] = legs.flatMap((leg) => leg.points);

export default function HomeScreen() {
  const mapRef = useRef<MapView>(null);

  const fitRoute = () => {
    mapRef.current?.fitToCoordinates(allPoints, {
      edgePadding: { top: 60, right: 40, bottom: 40, left: 40 },
      animated: false,
    });
  };

  return (
    <View style={styles.container}>
      <MapView ref={mapRef} style={styles.map} onMapReady={fitRoute}>
        {legs.map((leg, i) => (
          <Polyline
            key={`leg-${i}`}
            coordinates={leg.points}
            strokeColor={LEG_COLORS[i % LEG_COLORS.length]}
            strokeWidth={5}
          />
        ))}
        {stopCoords.map((coord, i) => (
          <Marker
            key={`stop-${i}`}
            coordinate={coord}
            title={stopNames[i]}
            description={i === 0 ? '출발' : i === stopCoords.length - 1 ? '도착' : `경유 ${i}`}
          >
            <View style={styles.marker}>
              <Text style={styles.markerText}>{i + 1}</Text>
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={styles.panel}>
        <Text style={styles.title}>
          총 {(route.distanceMeters / 1000).toFixed(1)}km · {formatMinutes(parseInt(route.duration, 10))}
        </Text>
        <ScrollView>
          {legs.map((leg, i) => (
            <View key={`row-${i}`} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: LEG_COLORS[i % LEG_COLORS.length] }]} />
              <Text style={styles.rowText}>
                {stopNames[i]} → {stopNames[i + 1]}
              </Text>
              <Text style={styles.rowMeta}>
                {(leg.meters / 1000).toFixed(1)}km · {formatMinutes(leg.seconds)}
              </Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  panel: {
    height: 210,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: '#ffffff',
  },
  title: { fontSize: 16, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  rowText: { flex: 1, fontSize: 14 },
  rowMeta: { fontSize: 13, color: '#6b7280' },
  marker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  markerText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});