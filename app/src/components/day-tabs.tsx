import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useColors, type Colors } from '@/hooks/theme';

type Props = {
  /** 일차별 장소 수. counts[0] = 1일차 */
  counts: number[];
  /** 아직 일차에 배정하지 않은 장소 수 */
  poolCount: number;
  /** 미배정 탭을 보고 있는지 */
  poolSelected: boolean;
  onSelectPool: () => void;
  active: number;
  /** 전체 일정 보기 중인지. 켜져 있으면 일차 탭은 선택되지 않은 모양이 된다. */
  overview: boolean;
  canAdd: boolean;
  disabled: boolean;
  onSelect: (index: number) => void;
  onSelectOverview: () => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

/**
 * 일차 선택 탭. 일차가 2개 이상이면 맨 앞에 "전체" 탭이 생기고, 그 다음에 "미배정" 탭(일차에 나누기 전 장소 보관함)이 온다.
 * 탭을 누르면 해당 일차(또는 전체)로 이동하고, 일차 탭을 길게 누르면 그 일차를 삭제한다.
 */
export function DayTabs({
  counts,
  poolCount,
  poolSelected,
  onSelectPool,
  active,
  overview,
  canAdd,
  disabled,
  onSelect,
  onSelectOverview,
  onAdd,
  onRemove,
}: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const total = counts.reduce((sum, count) => sum + count, 0);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled"
    >
      {counts.length > 1 && (
        <Pressable
          style={[styles.tab, overview && !poolSelected && styles.tabSelected]}
          onPress={onSelectOverview}
          disabled={disabled}
        >
          <Text style={[styles.tabText, overview && !poolSelected && styles.tabTextSelected]}>
            전체 · {total}
          </Text>
        </Pressable>
      )}

      {(counts.length > 1 || poolCount > 0) && (
        <Pressable
          style={[styles.tab, styles.poolTab, poolSelected && styles.tabSelected]}
          onPress={onSelectPool}
          disabled={disabled}
        >
          <Text style={[styles.tabText, poolSelected && styles.tabTextSelected]}>
            미배정 · {poolCount}
          </Text>
        </Pressable>
      )}

      {counts.map((count, index) => {
        const selected = !overview && !poolSelected && index === active;
        return (
          <Pressable
            key={index}
            style={[styles.tab, selected && styles.tabSelected]}
            onPress={() => onSelect(index)}
            onLongPress={() => onRemove(index)}
            delayLongPress={400}
            disabled={disabled}
            accessibilityHint="길게 누르면 이 일차를 삭제해요"
          >
            <Text style={[styles.tabText, selected && styles.tabTextSelected]}>
              {index + 1}일차 · {count}
            </Text>
          </Pressable>
        );
      })}

      {canAdd && (
        <Pressable style={styles.add} onPress={onAdd} disabled={disabled}>
          <Text style={styles.addText}>＋ 일차 추가</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  // ScrollView는 기본적으로 공간이 모자라면 줄어든다. 장소가 늘어도 탭 줄이 눌리지 않게 고정한다.
  scroll: { flexGrow: 0, flexShrink: 0, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.line,
  },
  poolTab: { borderStyle: 'dashed' },
  tabSelected: { backgroundColor: c.accent, borderColor: c.accent },
  tabText: { fontSize: 13, fontWeight: '600', color: c.text2 },
  tabTextSelected: { color: 'white' },
  add: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.faint,
  },
  addText: { fontSize: 13, color: c.muted },
});
