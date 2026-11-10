import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Days } from '@/lib/days';
import { formatKm, formatMinutes } from '@/lib/format';
import { CONNECTOR_COLOR, dayColor, type OverviewData } from '@/lib/overview';
import { describeStop, type StopView } from '@/lib/schedule';

type Props = {
  days: Days;
  /** 전체 경로를 아직 못 구했으면 null(장소 목록만 보여 준다) */
  data: OverviewData | null;
  onSelectDay: (index: number) => void;
  /** 영업시간을 확인한 결과(없으면 undefined). 확인하지 않았으면 아무것도 보여 주지 않는다. */
  stopOf: (placeId: string) => StopView | undefined;
  /** 일정이 바뀐 뒤의 이전 결과인지(회색으로 보여 준다) */
  hoursStale: boolean;
};

/** 전체 일정 보기: 일차별 장소와 이동 거리·시간, 일차 사이 이동을 한 목록으로 보여 준다. */
export function OverviewList({ days, data, onSelectDay, stopOf, hoursStale }: Props) {
  const approx = data?.mode === 'ESTIMATED' ? '약 ' : '';
  const lastFilled = days.reduce((last, day, index) => (day.length > 0 ? index : last), -1);

  if (lastFilled < 0) {
    return <Text style={styles.empty}>위 검색창에서 장소를 검색해 하나씩 담아 보세요.</Text>;
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
    >
      {days.map((places, dayIndex) => {
        const color = dayColor(dayIndex);
        const summary = data?.days[dayIndex];
        const connector = data?.connectors.find((c) => c.fromDay === dayIndex);

        return (
          <View key={dayIndex}>
            <Pressable style={styles.header} onPress={() => onSelectDay(dayIndex)}>
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text style={styles.headerTitle}>
                {dayIndex + 1}일차 · {places.length}곳
              </Text>
              {summary && places.length >= 2 && (
                <Text style={[styles.headerTotal, { color }]}>
                  {`${approx}${formatKm(summary.distanceMeters)} · ${approx}${formatMinutes(summary.durationSeconds)}`}
                </Text>
              )}
            </Pressable>

            {places.length === 0 ? (
              <Text style={styles.emptyDay}>비어 있어요</Text>
            ) : (
              places.map((p, i) => {
                const leg = summary?.legs[i];
                const stop = stopOf(p.placeId);
                const hours = stop ? describeStop(stop, hoursStale) : null;
                return (
                  <View key={`${dayIndex}-${p.placeId}`} style={styles.row}>
                    <View style={[styles.number, { backgroundColor: color }]}>
                      <Text style={styles.numberText}>{i + 1}</Text>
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
                      {hours && (
                        <Text style={[styles.hoursLine, { color: hours.color }]} numberOfLines={1}>
                          {hours.text}
                        </Text>
                      )}
                    </View>
                  </View>
                );
              })
            )}

            {connector && (
              <View style={styles.connector}>
                <Text style={styles.connectorText}>
                  {`↓ ${connector.fromDay + 1}일차 → ${connector.toDay + 1}일차 이동 · ${approx}${formatKm(connector.leg.distanceMeters)} · ${approx}${formatMinutes(connector.leg.durationSeconds)}`}
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  list: { paddingBottom: 8 },
  empty: { fontSize: 14, color: '#6b7280', paddingTop: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  headerTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#111827' },
  headerTotal: { fontSize: 13, fontWeight: '700' },
  emptyDay: { fontSize: 12, color: '#9ca3af', paddingLeft: 18, paddingBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingLeft: 4,
  },
  number: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  numberText: { fontSize: 12, fontWeight: '700', color: 'white' },
  rowText: { flex: 1 },
  name: { fontSize: 14, fontWeight: '600' },
  muted: { fontSize: 12, color: '#6b7280' },
  hoursLine: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  connector: {
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#f3f4f6',
    borderLeftWidth: 3,
    borderLeftColor: CONNECTOR_COLOR,
  },
  connectorText: { fontSize: 12, color: '#374151', fontWeight: '600' },
});