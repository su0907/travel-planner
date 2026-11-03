import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { DayTabs } from '@/components/day-tabs';
import { OverviewList } from '@/components/overview-list';
import type { Place } from '@/lib/api';
import { MAX_DAYS, type Days } from '@/lib/days';
import { formatKm, formatMinutes } from '@/lib/format';
import type { OverviewData } from '@/lib/overview';
import { LEG_COLORS, type RouteData } from '@/lib/route';

type Props = {
  height: number;
  bottomInset: number;
  /** 모든 일차의 장소(전체 일정 보기에서 사용) */
  days: Days;
  /** 지금 보고 있는 일차의 장소 */
  places: Place[];
  routeData: RouteData | null;
  inSync: boolean;
  /** 전체 일정 보기 중인지 */
  overview: boolean;
  /** 전체 일정의 경로. 아직 못 구했으면 null */
  overviewData: OverviewData | null;
  loading: boolean;
  splitting: boolean;
  error: string | null;
  canOptimize: boolean;
  tripTitle: string | null;
  saving: boolean;
  /** 일차별 장소 수 (dayCounts[0] = 1일차) */
  dayCounts: number[];
  activeDay: number;
  /** 모든 일차의 장소 수 합계 */
  totalPlaces: number;
  onSelectDay: (index: number) => void;
  onSelectOverview: () => void;
  onAddDay: () => void;
  onRemoveDay: (index: number) => void;
  onSplit: () => void;
  onMoveToDay: (placeId: string) => void;
  onOptimize: () => void;
  onSave: () => void;
  onOpenList: () => void;
  onClear: () => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (placeId: string) => void;
};

function roleLabel(index: number, total: number): string {
  if (index === 0) return '출발';
  if (index === total - 1) return '도착';
  return `경유${index}`;
}

/** 서버가 구글 경로를 못 구해 대체했을 때 보여 줄 안내 문구. 정상(자동차)이면 null. */
function routeModeNotice(mode: string): string | null {
  if (mode === 'ESTIMATED') {
    return '예상 경로(직선 기준)예요. 이 지역의 도로 경로를 불러오지 못해 거리·시간이 실제와 다를 수 있어요.';
  }
  if (mode === 'WALK') {
    return '자동차 경로를 찾지 못해 도보 경로로 보여 드려요.';
  }
  return null;
}

export function PlacePanel({
  height,
  bottomInset,
  days,
  places,
  routeData,
  inSync,
  overview,
  overviewData,
  loading,
  splitting,
  error,
  canOptimize,
  tripTitle,
  saving,
  dayCounts,
  activeDay,
  totalPlaces,
  onSelectDay,
  onSelectOverview,
  onAddDay,
  onRemoveDay,
  onSplit,
  onMoveToDay,
  onOptimize,
  onSave,
  onOpenList,
  onClear,
  onMove,
  onRemove,
}: Props) {
  // 전체 보기면 전체 경로, 아니면 지금 일차의 경로를 기준으로 합계·안내를 보여 준다.
  const mode = (overview ? overviewData?.mode : routeData?.result.mode) ?? 'DRIVE';
  const approx = mode === 'ESTIMATED' ? '약 ' : '';
  const hasRoute = overview ? overviewData !== null : routeData !== null;
  const modeNotice = hasRoute ? routeModeNotice(mode) : null;
  const totalDistance = overview
    ? overviewData?.totalDistanceMeters
    : routeData?.result.totalDistanceMeters;
  const totalDuration = overview
    ? overviewData?.totalDurationSeconds
    : routeData?.result.totalDurationSeconds;

  const busy = loading || splitting;
  const multiDay = dayCounts.length > 1;
  const nothingToClear = totalPlaces === 0 && dayCounts.length <= 1;

  return (
    <View style={[styles.panel, { height, paddingBottom: bottomInset + 8 }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>
            내 일정 ({dayCounts.length}일 · {totalPlaces}곳)
          </Text>
          {tripTitle && (
            <Text style={styles.savedTitle} numberOfLines={1}>
              저장됨 · {tripTitle}
            </Text>
          )}
        </View>
        {busy ? (
          <ActivityIndicator />
        ) : hasRoute && totalDistance !== undefined && totalDuration !== undefined ? (
          <Text style={styles.total}>
            {`${approx}${formatKm(totalDistance)} · ${approx}${formatMinutes(totalDuration)}`}
          </Text>
        ) : null}
      </View>

      <DayTabs
        counts={dayCounts}
        active={activeDay}
        overview={overview}
        canAdd={dayCounts.length < MAX_DAYS}
        disabled={splitting}
        onSelect={onSelectDay}
        onSelectOverview={onSelectOverview}
        onAdd={onAddDay}
        onRemove={onRemoveDay}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.actionScroll}
        contentContainerStyle={styles.actionRow}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          style={[styles.action, (!canOptimize || busy) && styles.disabledButton]}
          onPress={onOptimize}
          disabled={!canOptimize || busy}
        >
          <Text style={styles.actionText}>최적 순서</Text>
        </Pressable>
        <Pressable
          style={[styles.action, (totalPlaces < 2 || busy) && styles.disabledButton]}
          onPress={onSplit}
          disabled={totalPlaces < 2 || busy}
        >
          <Text style={styles.actionText}>일차 나누기</Text>
        </Pressable>
        <Pressable
          style={[styles.action, (totalPlaces === 0 || saving) && styles.disabledButton]}
          onPress={onSave}
          disabled={totalPlaces === 0 || saving}
        >
          <Text style={styles.actionText}>{saving ? '저장 중…' : '저장'}</Text>
        </Pressable>
        <Pressable style={styles.actionOutline} onPress={onOpenList}>
          <Text style={styles.actionOutlineText}>불러오기</Text>
        </Pressable>
        <Pressable
          style={[styles.actionOutline, nothingToClear && styles.disabledButton]}
          onPress={onClear}
          disabled={nothingToClear}
        >
          <Text style={styles.actionOutlineText}>전체 삭제</Text>
        </Pressable>
      </ScrollView>

      {overview && (
        <Text style={styles.hint}>
          전체 일정 보기예요. 일차를 누르면 그 일차로 이동해 고칠 수 있어요.
        </Text>
      )}

      {!overview && places.length >= 2 && !canOptimize && (
        <Text style={styles.hint}>
          최적 순서는 이 일차에 장소가 4곳 이상일 때 사용할 수 있어요.
        </Text>
      )}

      {modeNotice && <Text style={styles.notice}>{modeNotice}</Text>}

      {error && <Text style={styles.error}>{error}</Text>}

      {overview ? (
        <OverviewList days={days} data={overviewData} onSelectDay={onSelectDay} />
      ) : places.length === 0 ? (
        <Text style={styles.empty}>
          {totalPlaces > 0
            ? '이 일차에 담은 장소가 없어요. 다른 일차에서 옮기거나 위 검색창에서 담아 보세요.'
            : '위 검색창에서 장소를 검색해 하나씩 담아 보세요.'}
        </Text>
      ) : (
        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {places.map((p, i) => {
            const leg = inSync ? routeData?.result.legs[i] : undefined;
            const isLast = i === places.length - 1;
            const badgeColor = isLast ? '#6b7280' : LEG_COLORS[i % LEG_COLORS.length];

            return (
              <View key={p.placeId} style={styles.row}>
                <View style={[styles.badge, { backgroundColor: badgeColor }]}>
                  <Text style={styles.badgeText}>{roleLabel(i, places.length)}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.muted} numberOfLines={1}>
                    {leg
                      ? `다음 장소까지 ${approx}${formatKm(leg.distanceMeters)} · ${approx}${formatMinutes(leg.durationSeconds)}`
                      : p.address}
                  </Text>
                </View>
                <Pressable
                  style={styles.iconButton}
                  onPress={() => onMove(i, -1)}
                  disabled={i === 0}
                >
                  <Text style={[styles.iconText, i === 0 && styles.disabledText]}>▲</Text>
                </Pressable>
                <Pressable
                  style={styles.iconButton}
                  onPress={() => onMove(i, 1)}
                  disabled={isLast}
                >
                  <Text style={[styles.iconText, isLast && styles.disabledText]}>▼</Text>
                </Pressable>
                {multiDay && (
                  <Pressable style={styles.iconButton} onPress={() => onMoveToDay(p.placeId)}>
                    <Text style={styles.moveText}>⇄</Text>
                  </Pressable>
                )}
                <Pressable style={styles.iconButton} onPress={() => onRemove(p.placeId)}>
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  headerLeft: { flex: 1, paddingRight: 8 },
  title: { fontSize: 17, fontWeight: '700' },
  savedTitle: { fontSize: 12, color: '#16a34a', marginTop: 2 },
  total: { fontSize: 15, fontWeight: '700', color: '#1d4ed8' },
  // 버튼 줄도 줄어들지 않게 고정한다. 남는 공간은 아래 장소 목록(listScroll)이 쓴다.
  actionScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 6 },
  listScroll: { flex: 1 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  actionText: { color: 'white', fontSize: 13, fontWeight: '600' },
  actionOutline: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  actionOutlineText: { color: '#374151', fontSize: 13, fontWeight: '600' },
  disabledButton: { opacity: 0.4 },
  hint: { fontSize: 12, color: '#6b7280', marginBottom: 4 },
  notice: {
    fontSize: 12,
    color: '#b45309',
    backgroundColor: '#fffbeb',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 6,
  },
  empty: { fontSize: 14, color: '#6b7280', paddingTop: 16 },
  list: { paddingBottom: 8 },
  row: {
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
  rowText: { flex: 1, paddingRight: 6 },
  name: { fontSize: 15, fontWeight: '600' },
  muted: { fontSize: 12, color: '#6b7280' },
  iconButton: { paddingHorizontal: 8, paddingVertical: 6 },
  iconText: { fontSize: 14, color: '#374151' },
  disabledText: { color: '#d1d5db' },
  moveText: { fontSize: 15, color: '#1d4ed8' },
  removeText: { fontSize: 14, color: '#dc2626' },
  error: { color: '#dc2626', fontSize: 13, marginBottom: 4 },
});