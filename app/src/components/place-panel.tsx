import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { DayTabs } from '@/components/day-tabs';
import { formatDwell } from '@/components/dwell-modal';
import { OverviewList } from '@/components/overview-list';
import type { Place } from '@/lib/api';
import { MAX_DAYS, type Days } from '@/lib/days';
import { formatKm, formatMinutes } from '@/lib/format';
import { DEFAULT_DWELL_MINUTES, type HoursCheck } from '@/hooks/use-schedule-check';
import type { OverviewData } from '@/lib/overview';
import { LEG_COLORS, type RouteData } from '@/lib/route';
import { describeStop, settingsLabel, STALE_COLOR } from '@/lib/schedule';

/** 하단 패널이 멈추는 세 단계: 접힘(요약 한 줄) / 중간 / 펼침(목록을 넓게) */
export type PanelSnap = 'collapsed' | 'mid' | 'expanded';

/** 단계별 패널 높이(안전 영역 포함) */
export type PanelHeights = Record<PanelSnap, number>;

const SNAP_ORDER: PanelSnap[] = ['collapsed', 'mid', 'expanded'];

/** 손가락을 뗄 때 속도를 얼마나 반영해 다음 단계를 고를지(ms). 클수록 살짝 밀어도 넘어간다. */
const FLING_MS = 120;

/** 이 거리(px) 안에서 뗐으면 드래그가 아니라 탭으로 본다. */
const TAP_SLOP = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

type Props = {
  snap: PanelSnap;
  heights: PanelHeights;
  onSnapChange: (snap: PanelSnap) => void;
  bottomInset: number;
  /** 영업시간 확인(버튼·결과) */
  hours: HoursCheck;
  onCheckHours: () => void;
  /** 여행 설정(기간·공항 도착/출발 시각·하루 시작 시각) */
  startDate: string | null;
  arrivalTime: string | null;
  departureTime: string | null;
  dayStartTime: string;
  onOpenSettings: () => void;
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
  onClear: () => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (placeId: string) => void;
  /** 장소의 체류 시간을 고치는 창을 연다 */
  onEditDwell: (placeId: string) => void;
  /** 이 일차 밤의 숙소 줄을 보여 줄지(마지막 날과 전체 보기에서는 숨긴다) */
  showLodging: boolean;
  /** 이 일차 밤의 숙소 이름(정하지 않았으면 null) */
  lodgingName: string | null;
  onEditLodging: () => void;
  /** 장소 검색 화면을 연다(빈 일차 안내의 버튼) */
  onOpenSearch: () => void;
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
  snap,
  heights,
  onSnapChange,
  bottomInset,
  hours,
  onCheckHours,
  startDate,
  arrivalTime,
  departureTime,
  dayStartTime,
  onOpenSettings,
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
  onMove,
  onRemove,
  onEditDwell,
  showLodging,
  lodgingName,
  onEditLodging,
  onOpenSearch,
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

  // 요일별 영업시간을 펼쳐 둔 장소
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const busy = loading || splitting;
  const multiDay = dayCounts.length > 1;

  // ---------- 올렸다 내렸다 하는 동작 ----------
  const heightAnim = useRef(new Animated.Value(heights[snap])).current;
  const currentHeight = useRef(heights[snap]);

  // 드래그 중 콜백이 항상 최신 값을 보도록 ref 에 담아 둔다.
  const snapRef = useRef(snap);
  const heightsRef = useRef(heights);
  const onSnapChangeRef = useRef(onSnapChange);
  snapRef.current = snap;
  heightsRef.current = heights;
  onSnapChangeRef.current = onSnapChange;

  const dragStartHeight = useRef(heights[snap]);

  useEffect(() => {
    const id = heightAnim.addListener(({ value }) => {
      currentHeight.current = value;
    });
    return () => heightAnim.removeListener(id);
  }, [heightAnim]);

  const animateTo = useCallback(
    (target: PanelSnap) => {
      Animated.timing(heightAnim, {
        toValue: heightsRef.current[target],
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [heightAnim],
  );

  // 바깥에서 단계가 바뀌거나(지도를 눌러 접기 등) 화면 크기가 바뀌면 그 높이로 맞춘다.
  useEffect(() => {
    animateTo(snap);
  }, [snap, heights.collapsed, heights.mid, heights.expanded, animateTo]);

  const dragHandlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          heightAnim.stopAnimation();
          dragStartHeight.current = currentHeight.current;
        },
        onPanResponderMove: (_event, gesture) => {
          const { collapsed, expanded } = heightsRef.current;
          heightAnim.setValue(clamp(dragStartHeight.current - gesture.dy, collapsed, expanded));
        },
        onPanResponderRelease: (_event, gesture) => {
          const current = snapRef.current;
          const h = heightsRef.current;

          // 거의 움직이지 않고 뗐으면 탭: 접힘 ↔ 중간으로 바꾼다(펼침에서는 중간으로).
          if (Math.abs(gesture.dy) < TAP_SLOP && Math.abs(gesture.dx) < TAP_SLOP) {
            const next: PanelSnap = current === 'collapsed' ? 'mid' : current === 'mid' ? 'collapsed' : 'mid';
            animateTo(next);
            onSnapChangeRef.current(next);
            return;
          }

          // 놓은 위치에 속도를 조금 더한 지점에서 가장 가까운 단계로 붙는다.
          const projected = clamp(
            dragStartHeight.current - gesture.dy - gesture.vy * FLING_MS,
            h.collapsed,
            h.expanded,
          );
          let next: PanelSnap = SNAP_ORDER[0];
          for (const candidate of SNAP_ORDER) {
            if (Math.abs(h[candidate] - projected) < Math.abs(h[next] - projected)) {
              next = candidate;
            }
          }
          animateTo(next);
          if (next !== current) {
            onSnapChangeRef.current(next);
          }
        },
        onPanResponderTerminate: () => {
          animateTo(snapRef.current);
        },
      }).panHandlers,
    [heightAnim, animateTo],
  );

  return (
    <Animated.View
      style={[styles.panel, { height: heightAnim, paddingBottom: bottomInset + 8 }]}
    >
      {/* 손잡이와 요약 줄: 여기를 드래그하거나 탭하면 패널이 올라가고 내려간다. */}
      <View
        {...dragHandlers}
        style={styles.dragArea}
        accessibilityRole="adjustable"
        accessibilityLabel="일정 패널. 위아래로 밀어서 펼치거나 접습니다"
      >
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.title} numberOfLines={1}>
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
      </View>

      {/* 접힌 상태에서는 아래 내용이 잘려 보이지 않고, 눌리지도 않는다. */}
      <View style={styles.body} pointerEvents={snap === 'collapsed' ? 'none' : 'auto'}>
        <Pressable style={styles.settingsRow} onPress={onOpenSettings}>
          <Text
            style={[styles.settingsText, startDate === null && styles.settingsEmpty]}
            numberOfLines={2}
          >
            {settingsLabel(startDate, days.length, dayStartTime, arrivalTime, departureTime)}
          </Text>
          <Text style={styles.settingsEdit}>변경</Text>
        </Pressable>

        {showLodging && (
          <Pressable style={styles.settingsRow} onPress={onEditLodging}>
            <Text
              style={[styles.settingsText, lodgingName === null && styles.settingsEmpty]}
              numberOfLines={1}
            >
              {lodgingName ? `숙소(이 날 밤) · ${lodgingName}` : '이 날 밤 숙소를 정해 보세요'}
            </Text>
            <Text style={styles.settingsEdit}>{lodgingName ? '변경' : '지정'}</Text>
          </Pressable>
        )}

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
            style={[styles.action, (totalPlaces < 2 || busy) && styles.disabledButton]}
            onPress={onSplit}
            disabled={totalPlaces < 2 || busy}
          >
            <Text style={styles.actionText}>자동 배분</Text>
          </Pressable>
          <Pressable
            style={[styles.action, (!canOptimize || busy) && styles.disabledButton]}
            onPress={onOptimize}
            disabled={!canOptimize || busy}
          >
            <Text style={styles.actionText}>최적 순서</Text>
          </Pressable>
          <Pressable
            style={[styles.action, (totalPlaces === 0 || hours.checking) && styles.disabledButton]}
            onPress={onCheckHours}
            disabled={totalPlaces === 0 || hours.checking}
          >
            <Text style={styles.actionText}>{hours.checking ? '확인 중…' : '영업시간 확인'}</Text>
          </Pressable>
          <Pressable
            style={[styles.action, (totalPlaces === 0 || saving) && styles.disabledButton]}
            onPress={onSave}
            disabled={totalPlaces === 0 || saving}
          >
            <Text style={styles.actionText}>{saving ? '저장 중…' : '저장'}</Text>
          </Pressable>
        </ScrollView>

        {overview && (
          <Text style={styles.hint}>
            전체 일정 보기예요. 일차를 누르면 그 일차로 이동해 고칠 수 있어요.
          </Text>
        )}

        {!overview && places.length === 1 && (
          <Text style={styles.hint}>장소를 한 곳 더 담으면 이동 경로와 시간이 나와요.</Text>
        )}

        {!overview && places.length >= 2 && !canOptimize && (
          <Text style={styles.hint}>
            최적 순서는 이 일차에 장소가 4곳 이상일 때 사용할 수 있어요.
          </Text>
        )}

        {modeNotice && <Text style={styles.notice}>{modeNotice}</Text>}

        {error && <Text style={styles.error}>{error}</Text>}

        {hours.error && <Text style={styles.error}>{hours.error}</Text>}

        {hours.summary && (
          <View style={styles.hoursSummary}>
            <Text style={[styles.hoursHeadline, { color: hours.summary.color }]}>
              {hours.summary.headline}
            </Text>
            <Text style={styles.hoursNote}>{hours.summary.note}</Text>
          </View>
        )}

        {overview ? (
          <OverviewList
            days={days}
            data={overviewData}
            onSelectDay={onSelectDay}
            stopOf={hours.stopOf}
            hoursStale={hours.stale}
          />
        ) : places.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {totalPlaces > 0 ? '이 일차는 아직 비어 있어요' : '아직 담은 장소가 없어요'}
            </Text>
            <Text style={styles.empty}>
              {totalPlaces > 0
                ? '새 장소를 검색해 담거나, 다른 일차 탭에서 ⇄ 버튼으로 이 일차로 옮길 수 있어요.'
                : '장소를 검색하거나, 지도에서 장소를 눌러 바로 담아 보세요. 담은 장소는 일차별로 나누고 경로까지 그려 드려요.'}
            </Text>
            <Pressable style={styles.emptyButton} onPress={onOpenSearch}>
              <Text style={styles.emptyButtonText}>장소 검색</Text>
            </Pressable>
          </View>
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
              const stop = hours.stopOf(p.placeId);
              const stopHours = stop ? describeStop(stop, hours.stale) : null;
              const expanded = expandedId === p.placeId && stop?.weeklyHours != null;

              return (
                <View key={p.placeId} style={styles.row}>
                  <View style={[styles.badge, { backgroundColor: badgeColor }]}>
                    <Text style={styles.badgeText}>{roleLabel(i, places.length)}</Text>
                  </View>
                  <Pressable
                    style={styles.rowText}
                    disabled={stop?.weeklyHours == null}
                    onPress={() => setExpandedId(expanded ? null : p.placeId)}
                  >
                    <Text style={styles.name} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {leg
                        ? `다음 장소까지 ${approx}${formatKm(leg.distanceMeters)} · ${approx}${formatMinutes(leg.durationSeconds)}`
                        : p.address}
                    </Text>
                    <Pressable hitSlop={6} onPress={() => onEditDwell(p.placeId)}>
                      <Text style={styles.dwellLine} numberOfLines={1}>
                        {`머무는 시간 ${formatDwell(p.dwellMinutes ?? DEFAULT_DWELL_MINUTES)}${p.dwellMinutes === undefined ? ' (기본)' : ''}  ›`}
                      </Text>
                    </Pressable>
                    {stopHours && (
                      <Text style={[styles.hoursLine, { color: stopHours.color }]} numberOfLines={1}>
                        {stopHours.text}
                        {stop?.weeklyHours != null ? (expanded ? '  ▴' : '  ▾') : ''}
                      </Text>
                    )}
                    {expanded && stop?.weeklyHours && (
                      <View style={styles.weekly}>
                        {stop.weeklyHours.map((line, dayIndex) => (
                          <Text
                            key={line}
                            style={[
                              styles.weeklyLine,
                              dayIndex === stop.weekdayIndex && styles.weeklyToday,
                              hours.stale && { color: STALE_COLOR },
                            ]}
                          >
                            {line}
                            {dayIndex === stop.weekdayIndex ? '  ← 도착 요일' : ''}
                          </Text>
                        ))}
                      </View>
                    )}
                  </Pressable>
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
    </Animated.View>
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
    paddingTop: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  // 손잡이 + 요약 줄. 접힌 높이가 이 영역에 딱 맞도록 높이를 고정한다.
  dragArea: { flexShrink: 0 },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#d1d5db',
    marginBottom: 8,
  },
  header: {
    height: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  // 남는 높이를 쓰되, 부모가 작아지면 안쪽을 잘라 낸다.
  body: { flex: 1, overflow: 'hidden' },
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
  emptyBox: { paddingTop: 14, alignItems: 'flex-start' },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#111827', marginBottom: 4 },
  empty: { fontSize: 13, color: '#6b7280', lineHeight: 19 },
  emptyButton: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  emptyButtonText: { color: 'white', fontSize: 13, fontWeight: '700' },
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
  hoursLine: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  dwellLine: { fontSize: 12, color: '#1d4ed8', marginTop: 1 },
  weekly: { marginTop: 4, paddingVertical: 4, paddingHorizontal: 8, backgroundColor: '#f9fafb', borderRadius: 6 },
  weeklyLine: { fontSize: 12, color: '#374151', lineHeight: 18 },
  weeklyToday: { fontWeight: '700', color: '#111827' },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 6,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
  },
  settingsText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#111827' },
  settingsEmpty: { color: '#b45309' },
  settingsEdit: { fontSize: 13, fontWeight: '700', color: '#1d4ed8', paddingLeft: 8 },
  hoursSummary: {
    backgroundColor: '#f9fafb',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 6,
  },
  hoursHeadline: { fontSize: 13, fontWeight: '700' },
  hoursNote: { fontSize: 11, color: '#6b7280', marginTop: 2 },
  iconButton: { paddingHorizontal: 8, paddingVertical: 6 },
  iconText: { fontSize: 14, color: '#374151' },
  disabledText: { color: '#d1d5db' },
  moveText: { fontSize: 15, color: '#1d4ed8' },
  removeText: { fontSize: 14, color: '#dc2626' },
  error: { color: '#dc2626', fontSize: 13, marginBottom: 4 },
});