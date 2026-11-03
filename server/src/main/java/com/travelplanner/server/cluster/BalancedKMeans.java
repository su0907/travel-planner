package com.travelplanner.server.cluster;

import java.util.Arrays;
import java.util.Comparator;
import java.util.Random;

/**
 * 군집 크기를 [최소, 최대] 범위 안에서만 지키는 K-means.
 * (클래스 이름은 처음의 "정확히 같은 크기" 버전에서 이어 쓴다. 지금은 가까운 곳끼리 묶는 것을 우선한다.)
 * 외부 라이브러리 없이 동작하는 순수 계산이다. 좌표는 km 단위의 평면 좌표(x, y)로 받는다.
 *
 * 순서: k-means++ 로 시작 중심을 고르고, "크기 한도가 있는 배정 → 중심 갱신"을
 * 배정이 더 바뀌지 않을 때까지 반복한다. 이를 여러 번 다시 시작해 제곱 거리 합이 가장 작은 결과를 쓴다.
 *
 * 크기 한도 안에서는 장소 수가 서로 달라도 된다(예: 12곳을 5 / 5 / 2 로). 억지로 같은 수로 맞추다가
 * 멀리 떨어진 장소가 다른 묶음에 섞이는 일을 막기 위해서다.
 */
final class BalancedKMeans {

    private static final int MAX_ITERATIONS = 100;

    private BalancedKMeans() {
    }

    /**
     * @param assignment      점마다 속한 군집 번호(0 ~ k-1)
     * @param inertia         각 점과 소속 군집 중심 사이 거리 제곱의 합(작을수록 촘촘함)
     * @param totalVariance   모든 점과 전체 중심 사이 거리 제곱의 합(군집 전 기준값)
     */
    record Result(int[] assignment, double inertia, double totalVariance) {

        /** 군집으로 나눠서 설명되는 분산 비율(0~1). 높을수록 지리적으로 뚜렷하게 나뉜 것. */
        double explainedRatio() {
            if (totalVariance <= 0) {
                return 0;
            }
            return Math.max(0, Math.min(1, 1 - inertia / totalVariance));
        }
    }

    /**
     * 같은 입력이면 항상 같은 결과가 나온다(seed 고정).
     * 입력 순서와 무관하게 하려면 호출하는 쪽에서 점을 일정한 순서로 정렬해서 넘긴다.
     *
     * @param points   점들의 평면 좌표. points[i] = {x, y}. 점 개수는 k 이상이어야 한다.
     * @param k        군집(일차) 개수
     * @param restarts 다시 시작 횟수
     * @param minSize  군집 하나의 최소 크기(1 이상). k * minSize 가 점 개수 이하여야 한다.
     * @param maxSize  군집 하나의 최대 크기. minSize 이상이고, k * maxSize 가 점 개수 이상이어야 한다.
     */
    static Result cluster(double[][] points, int k, long seed, int restarts, int minSize, int maxSize) {
        int n = points.length;
        if (k < 1 || n < k) {
            throw new IllegalArgumentException("점 개수(" + n + ")가 군집 개수(" + k + ")보다 적습니다.");
        }
        if (minSize < 1 || maxSize < minSize || (long) k * minSize > n || (long) k * maxSize < n) {
            throw new IllegalArgumentException("크기 한도(" + minSize + "~" + maxSize + ")로 "
                    + n + "개를 " + k + "개 군집에 나눌 수 없습니다.");
        }

        double[] globalCenter = mean(points, new int[n], 1)[0];
        double total = 0;
        for (double[] p : points) {
            total += squaredDistance(p, globalCenter);
        }
        if (k == 1) {
            return new Result(new int[n], total, total);
        }

        Result best = null;
        for (int attempt = 0; attempt < Math.max(1, restarts); attempt++) {
            Random random = new Random(seed + attempt * 7919L);
            double[][] centers = kMeansPlusPlus(points, k, random);

            int[] assignment = new int[n];
            Arrays.fill(assignment, -1);
            for (int iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
                int[] next = assignBounded(points, centers, k, minSize, maxSize);
                if (Arrays.equals(next, assignment)) {
                    break;
                }
                assignment = next;
                centers = mean(points, assignment, k);
            }

            double inertia = 0;
            for (int i = 0; i < n; i++) {
                inertia += squaredDistance(points[i], centers[assignment[i]]);
            }
            if (best == null || inertia < best.inertia() - 1e-9) {
                best = new Result(assignment, inertia, total);
            }
        }
        return best;
    }

    /**
     * 크기 한도 안에서 가까운 군집에 배정한다.
     *
     * 1) 가까운 군집과 두 번째로 가까운 군집의 거리 차이(후회값)가 큰 점부터, 자리가 남은(최대 크기 미만) 가장 가까운
     *    군집에 넣는다. 소속이 뚜렷한 점이 먼저 자리를 잡고, 애매한 점이 나중에 남는 자리로 간다.
     * 2) 최소 크기에 못 미치는 군집은, 최소 크기를 넘는 다른 군집에서 "옮겨도 손해가 가장 적은 점"을
     *    하나씩 가져와 채운다. 한도를 벗어난 군집만 손대므로 나머지 묶음은 그대로다.
     */
    private static int[] assignBounded(double[][] points, double[][] centers, int k, int minSize, int maxSize) {
        int n = points.length;

        double[][] distance = new double[n][k];
        double[] regret = new double[n];
        for (int i = 0; i < n; i++) {
            double first = Double.MAX_VALUE;
            double second = Double.MAX_VALUE;
            for (int c = 0; c < k; c++) {
                double d = squaredDistance(points[i], centers[c]);
                distance[i][c] = d;
                if (d < first) {
                    second = first;
                    first = d;
                } else if (d < second) {
                    second = d;
                }
            }
            regret[i] = second - first;
        }

        Integer[] order = new Integer[n];
        for (int i = 0; i < n; i++) {
            order[i] = i;
        }
        Arrays.sort(order, Comparator
                .<Integer>comparingDouble(i -> -regret[i])
                .thenComparingInt(i -> i));

        int[] assignment = new int[n];
        int[] size = new int[k];

        for (int point : order) {
            final double[] row = distance[point];
            Integer[] candidates = new Integer[k];
            for (int c = 0; c < k; c++) {
                candidates[c] = c;
            }
            Arrays.sort(candidates, Comparator
                    .<Integer>comparingDouble(c -> row[c])
                    .thenComparingInt(c -> c));

            int chosen = -1;
            for (int c : candidates) {
                if (size[c] < maxSize) {
                    chosen = c;
                    break;
                }
            }
            if (chosen < 0) {
                throw new IllegalStateException("최대 크기 한도가 점 개수보다 작아 배정할 수 없습니다.");
            }
            assignment[point] = chosen;
            size[chosen]++;
        }

        fillToMinimum(distance, assignment, size, minSize);
        return assignment;
    }

    /** 최소 크기에 못 미치는 군집을, 여유 있는 군집에서 손해가 가장 적은 점을 가져와 채운다. */
    private static void fillToMinimum(double[][] distance, int[] assignment, int[] size, int minSize) {
        int n = assignment.length;
        int k = size.length;

        while (true) {
            int needy = -1;
            for (int c = 0; c < k; c++) {
                if (size[c] < minSize && (needy < 0 || size[c] < size[needy])) {
                    needy = c;
                }
            }
            if (needy < 0) {
                return;
            }

            int bestPoint = -1;
            double bestCost = Double.MAX_VALUE;
            for (int i = 0; i < n; i++) {
                int from = assignment[i];
                if (from == needy || size[from] <= minSize) {
                    continue; // 이미 그 군집이거나, 줄이면 최소 크기에 못 미치게 되는 군집
                }
                double cost = distance[i][needy] - distance[i][from];
                if (cost < bestCost) {
                    bestCost = cost;
                    bestPoint = i;
                }
            }
            if (bestPoint < 0) {
                throw new IllegalStateException("최소 크기를 채울 수 없습니다.");
            }
            size[assignment[bestPoint]]--;
            assignment[bestPoint] = needy;
            size[needy]++;
        }
    }

    /** k-means++ : 이미 고른 중심에서 멀리 떨어진 점일수록 다음 중심으로 뽑힐 확률이 높다. */
    private static double[][] kMeansPlusPlus(double[][] points, int k, Random random) {
        int n = points.length;
        double[][] centers = new double[k][];
        centers[0] = points[random.nextInt(n)].clone();

        double[] nearest = new double[n];
        Arrays.fill(nearest, Double.MAX_VALUE);

        for (int c = 1; c < k; c++) {
            double sum = 0;
            for (int i = 0; i < n; i++) {
                nearest[i] = Math.min(nearest[i], squaredDistance(points[i], centers[c - 1]));
                sum += nearest[i];
            }

            int pick;
            if (sum <= 0) {
                pick = random.nextInt(n); // 모든 점이 같은 위치
            } else {
                double target = random.nextDouble() * sum;
                double accumulated = 0;
                pick = n - 1;
                for (int i = 0; i < n; i++) {
                    accumulated += nearest[i];
                    if (accumulated >= target) {
                        pick = i;
                        break;
                    }
                }
            }
            centers[c] = points[pick].clone();
        }
        return centers;
    }

    /** 군집별 중심(평균 좌표). */
    static double[][] mean(double[][] points, int[] assignment, int k) {
        double[][] sums = new double[k][2];
        int[] counts = new int[k];
        for (int i = 0; i < points.length; i++) {
            int c = assignment[i];
            sums[c][0] += points[i][0];
            sums[c][1] += points[i][1];
            counts[c]++;
        }
        for (int c = 0; c < k; c++) {
            if (counts[c] > 0) {
                sums[c][0] /= counts[c];
                sums[c][1] /= counts[c];
            }
        }
        return sums;
    }

    static double squaredDistance(double[] a, double[] b) {
        double dx = a[0] - b[0];
        double dy = a[1] - b[1];
        return dx * dx + dy * dy;
    }
}