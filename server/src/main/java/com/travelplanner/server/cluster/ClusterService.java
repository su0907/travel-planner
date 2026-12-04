package com.travelplanner.server.cluster;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * 장소들을 일차별로 나눈다. 외부 API를 부르지 않는 계산이라 호출 비용이 없다.
 *
 * 같은 장소 집합이면 입력 순서가 달라도 같은 결과가 나오도록, 좌표 순으로 정렬한 뒤 고정 시드로 계산한다.
 * 일차별 장소 수는 같게 맞추지 않고, 하루 최소·최대 한도 안에서 가까운 장소끼리 묶는다.
 */
@Service
public class ClusterService {

    private static final long SEED = 42L;
    private static final int RESTARTS = 10;

    /** 지구 반지름(km)로 계산한 위도 1도의 길이. */
    private static final double KM_PER_DEGREE = Math.PI / 180.0 * 6371.0088;

    public ClusterDto.Response split(ClusterDto.Request request) {
        List<ClusterDto.Place> places = request.places();
        int n = places.size();
        int k = request.dayCount();

        validate(places, k);
        int[] bounds = resolveBounds(n, k, request.minPerDay(), request.maxPerDay());
        int minSize = bounds[0];
        int maxSize = bounds[1];

        // 입력 순서와 무관한 결과를 위해 (위도, 경도, placeId) 순으로 정렬한 인덱스
        List<Integer> canonical = IntStream.range(0, n).boxed()
                .sorted(Comparator
                        .<Integer>comparingDouble(i -> places.get(i).latitude())
                        .thenComparingDouble(i -> places.get(i).longitude())
                        .thenComparing(i -> places.get(i).placeId()))
                .toList();

        // 위도·경도를 km 단위 평면 좌표로 바꾼다 (평균 위도 기준, 날짜 변경선 처리 포함)
        double meanLatitude = places.stream().mapToDouble(ClusterDto.Place::latitude).average().orElse(0);
        double referenceLongitude = places.get(canonical.get(0)).longitude();
        Projection projection = new Projection(meanLatitude, referenceLongitude);

        double[][] points = new double[n][];
        for (int i = 0; i < n; i++) {
            ClusterDto.Place place = places.get(canonical.get(i));
            points[i] = projection.toPlane(place.latitude(), place.longitude());
        }

        BalancedKMeans.Result result = BalancedKMeans.cluster(points, k, SEED, RESTARTS, minSize, maxSize);

        // 군집별 소속 장소(원래 입력 순서 유지)와 중심
        List<List<Integer>> members = new ArrayList<>();
        for (int c = 0; c < k; c++) {
            members.add(new ArrayList<>());
        }
        for (int i = 0; i < n; i++) {
            members.get(result.assignment()[i]).add(canonical.get(i));
        }
        members.forEach(list -> list.sort(Integer::compareTo));
        double[][] centers = BalancedKMeans.mean(points, result.assignment(), k);

        // 일차 순서: 시작 기준점(공항·숙소, 없으면 첫 번째 장소)에서 끝 기준점(있을 때)까지 이동 거리가 가장 짧은 순서로 정한다
        double[] start = request.lodging() != null
                ? projection.toPlane(request.lodging().latitude(), request.lodging().longitude())
                : projection.toPlane(places.get(0).latitude(), places.get(0).longitude());
        double[] end = request.endPoint() != null
                ? projection.toPlane(request.endPoint().latitude(), request.endPoint().longitude())
                : null;
        List<Integer> dayOrder = orderDays(centers, start, end);

        List<ClusterDto.Day> days = new ArrayList<>();
        for (int d = 0; d < dayOrder.size(); d++) {
            List<String> placeIds = members.get(dayOrder.get(d)).stream()
                    .map(index -> places.get(index).placeId())
                    .toList();
            days.add(new ClusterDto.Day(d + 1, placeIds));
        }
        return new ClusterDto.Response(days, result.explainedRatio());
    }

    private void validate(List<ClusterDto.Place> places, int dayCount) {
        if (dayCount > places.size()) {
            throw new ClusterException(HttpStatus.BAD_REQUEST,
                    "일수(" + dayCount + ")가 장소 수(" + places.size() + ")보다 많습니다.");
        }
        Set<String> seen = new HashSet<>();
        for (ClusterDto.Place place : places) {
            if (!seen.add(place.placeId())) {
                throw new ClusterException(HttpStatus.BAD_REQUEST,
                        "같은 장소가 중복되었습니다: " + place.placeId());
            }
        }
    }

    /**
     * 하루에 담을 장소 수의 [최소, 최대]를 정한다.
     * 기본값: 최소 2곳(장소가 일수의 2배보다 적으면 1곳), 최대 올림(장소 수 ÷ 일수 × 1.5).
     * 직접 지정한 값이 이 장소 수로는 지킬 수 없으면 400으로 알려 준다.
     */
    private int[] resolveBounds(int placeCount, int dayCount, Integer requestedMin, Integer requestedMax) {
        int defaultMin = placeCount >= 2 * dayCount ? 2 : 1;
        // 올림(1.5 * n / k) 을 정수 계산으로: ceil(3n / 2k)
        int defaultMax = Math.min(placeCount, (3 * placeCount + 2 * dayCount - 1) / (2 * dayCount));

        int minSize = requestedMin != null ? requestedMin : defaultMin;
        int maxSize = requestedMax != null ? requestedMax : Math.max(defaultMax, minSize);

        if (minSize > maxSize) {
            throw new ClusterException(HttpStatus.BAD_REQUEST,
                    "하루 최소(" + minSize + "곳)가 최대(" + maxSize + "곳)보다 클 수 없습니다.");
        }
        if ((long) dayCount * minSize > placeCount) {
            throw new ClusterException(HttpStatus.BAD_REQUEST,
                    "하루 최소 " + minSize + "곳이면 " + dayCount + "일에 " + (dayCount * minSize)
                            + "곳이 필요합니다(현재 " + placeCount + "곳).");
        }
        if ((long) dayCount * maxSize < placeCount) {
            throw new ClusterException(HttpStatus.BAD_REQUEST,
                    "하루 최대 " + maxSize + "곳이면 " + dayCount + "일에 " + (dayCount * maxSize)
                            + "곳까지만 담을 수 있습니다(현재 " + placeCount + "곳).");
        }
        return new int[] {minSize, maxSize};
    }

    /** 묶음이 이 수 이하이면 모든 순서를 따져 가장 짧은 경로를 찾는다(8! = 40320가지). 넘으면 가까운 곳부터 잇는다. */
    private static final int MAX_EXACT_ORDER = 8;

    /**
     * 일차(묶음) 순서를 정한다. 시작 지점에서 출발해 모든 묶음의 중심을 한 번씩 지나
     * 끝 지점(end 가 null 이면 마지막 묶음에서 끝)까지 가는 거리가 가장 짧은 순서다.
     * 거리가 같으면 번호가 작은 순서를 고른다(같은 입력이면 항상 같은 결과).
     */
    private List<Integer> orderDays(double[][] centers, double[] start, double[] end) {
        int k = centers.length;
        if (k > MAX_EXACT_ORDER) {
            return orderByNearestChain(centers, start);
        }
        int[] best = new int[k];
        double[] bestCost = {Double.MAX_VALUE};
        searchOrder(centers, start, end, new int[k], new boolean[k], 0, 0.0, best, bestCost);
        List<Integer> order = new ArrayList<>();
        for (int c : best) {
            order.add(c);
        }
        return order;
    }

    private void searchOrder(double[][] centers, double[] from, double[] end, int[] current, boolean[] used,
                             int depth, double cost, int[] best, double[] bestCost) {
        int k = centers.length;
        if (cost >= bestCost[0] - 1e-9) {
            return;
        }
        if (depth == k) {
            double total = cost;
            if (end != null) {
                total += Math.sqrt(BalancedKMeans.squaredDistance(centers[current[k - 1]], end));
            }
            if (total < bestCost[0] - 1e-9) {
                bestCost[0] = total;
                System.arraycopy(current, 0, best, 0, k);
            }
            return;
        }
        for (int c = 0; c < k; c++) {
            if (used[c]) {
                continue;
            }
            used[c] = true;
            current[depth] = c;
            double step = Math.sqrt(BalancedKMeans.squaredDistance(from, centers[c]));
            searchOrder(centers, centers[c], end, current, used, depth + 1, cost + step, best, bestCost);
            used[c] = false;
        }
    }

    /** 기준점에서 가장 가까운 중심부터, 매번 현재 위치에서 가장 가까운 남은 중심으로 이어 간다. */
    private List<Integer> orderByNearestChain(double[][] centers, double[] start) {
        List<Integer> remaining = new ArrayList<>(IntStream.range(0, centers.length).boxed().toList());
        List<Integer> order = new ArrayList<>();
        double[] current = start;
        while (!remaining.isEmpty()) {
            final double[] from = current;
            int next = remaining.stream()
                    .min(Comparator
                            .<Integer>comparingDouble(c -> BalancedKMeans.squaredDistance(from, centers[c]))
                            .thenComparingInt(c -> c))
                    .orElseThrow();
            order.add(next);
            remaining.remove(Integer.valueOf(next));
            current = centers[next];
        }
        return order;
    }

    /** 위도·경도를 km 단위 평면 좌표로 바꾼다. 도시·지역 규모에서 충분히 정확하다. */
    private static final class Projection {

        private final double meanLatitude;
        private final double referenceLongitude;
        private final double kmPerDegreeLongitude;

        Projection(double meanLatitude, double referenceLongitude) {
            this.meanLatitude = meanLatitude;
            this.referenceLongitude = referenceLongitude;
            this.kmPerDegreeLongitude = KM_PER_DEGREE * Math.cos(Math.toRadians(meanLatitude));
        }

        double[] toPlane(double latitude, double longitude) {
            double dLongitude = wrapDegrees(longitude - referenceLongitude);
            return new double[] {dLongitude * kmPerDegreeLongitude, (latitude - meanLatitude) * KM_PER_DEGREE};
        }

        /** 경도 차이를 (-180, 180] 범위로 맞춘다. 날짜 변경선(±180도)을 가로지르는 경우를 위해서다. */
        private static double wrapDegrees(double degrees) {
            double wrapped = degrees;
            while (wrapped > 180) {
                wrapped -= 360;
            }
            while (wrapped <= -180) {
                wrapped += 360;
            }
            return wrapped;
        }
    }
}
