package com.travelplanner.server.route;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 외부 호출 없이 동작하는 순수 계산 모음.
 * 구글 경로를 못 얻을 때 쓰는 "직선 기준 예상 경로"를 만들 때 사용한다.
 */
final class RouteGeometry {

    private static final double EARTH_RADIUS_METERS = 6_371_000.0;
    private static final int MAX_TWO_OPT_ROUNDS = 100;

    private RouteGeometry() {
    }

    record LatLng(double latitude, double longitude) {
    }

    /** 두 좌표 사이의 직선(대원) 거리, 미터. */
    static double haversineMeters(LatLng a, LatLng b) {
        double lat1 = Math.toRadians(a.latitude());
        double lat2 = Math.toRadians(b.latitude());
        double dLat = lat2 - lat1;
        double dLng = Math.toRadians(b.longitude() - a.longitude());

        double h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1.0, Math.sqrt(h)));
    }

    /**
     * 출발지와 도착지를 고정하고 경유지 방문 순서를 정한다.
     * 가장 가까운 곳부터 고르는 방식(nearest neighbor) 뒤에 2-opt로 한 번 다듬는다.
     *
     * @return 경유지 인덱스를 방문 순서대로 나열한 값. 예) [2, 0, 1]
     */
    static List<Integer> optimizeOrder(LatLng origin, LatLng destination, List<LatLng> intermediates) {
        int count = intermediates.size();
        List<Integer> order = new ArrayList<>(count);
        boolean[] used = new boolean[count];

        LatLng current = origin;
        for (int step = 0; step < count; step++) {
            int best = -1;
            double bestDistance = Double.MAX_VALUE;
            for (int i = 0; i < count; i++) {
                if (used[i]) {
                    continue;
                }
                double distance = haversineMeters(current, intermediates.get(i));
                if (distance < bestDistance) {
                    bestDistance = distance;
                    best = i;
                }
            }
            used[best] = true;
            order.add(best);
            current = intermediates.get(best);
        }

        twoOpt(order, origin, destination, intermediates);
        return order;
    }

    /** 경로 일부를 뒤집어 더 짧아지면 그대로 두는 과정을 더 줄어들지 않을 때까지 반복한다. */
    private static void twoOpt(List<Integer> order, LatLng origin, LatLng destination, List<LatLng> intermediates) {
        int count = order.size();
        double bestLength = pathLength(order, origin, destination, intermediates);

        boolean improved = true;
        for (int round = 0; improved && round < MAX_TWO_OPT_ROUNDS; round++) {
            improved = false;
            for (int i = 0; i < count - 1; i++) {
                for (int j = i + 1; j < count; j++) {
                    Collections.reverse(order.subList(i, j + 1));
                    double length = pathLength(order, origin, destination, intermediates);
                    if (length < bestLength - 1e-6) {
                        bestLength = length;
                        improved = true;
                    } else {
                        Collections.reverse(order.subList(i, j + 1));
                    }
                }
            }
        }
    }

    /** 출발지 → 경유지(주어진 순서) → 도착지 직선 거리의 합. */
    static double pathLength(List<Integer> order, LatLng origin, LatLng destination, List<LatLng> intermediates) {
        double total = 0;
        LatLng previous = origin;
        for (int index : order) {
            LatLng next = intermediates.get(index);
            total += haversineMeters(previous, next);
            previous = next;
        }
        return total + haversineMeters(previous, destination);
    }

    /** 구글 인코딩 폴리라인(정밀도 5)으로 바꾼다. 앱의 decodePolyline이 그대로 읽는다. */
    static String encodePolyline(List<LatLng> points) {
        StringBuilder encoded = new StringBuilder();
        long previousLat = 0;
        long previousLng = 0;
        for (LatLng point : points) {
            long lat = Math.round(point.latitude() * 1e5);
            long lng = Math.round(point.longitude() * 1e5);
            encodeValue(lat - previousLat, encoded);
            encodeValue(lng - previousLng, encoded);
            previousLat = lat;
            previousLng = lng;
        }
        return encoded.toString();
    }

    private static void encodeValue(long value, StringBuilder out) {
        long shifted = value < 0 ? ~(value << 1) : (value << 1);
        while (shifted >= 0x20) {
            out.append((char) ((0x20 | (shifted & 0x1f)) + 63));
            shifted >>= 5;
        }
        out.append((char) (shifted + 63));
    }
}