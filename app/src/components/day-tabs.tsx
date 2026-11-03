import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

type Props = {
  /** 일차별 장소 수. counts[0] = 1일차 */
  counts: number[];
  active: number;
  canAdd: boolean;
  disabled: boolean;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

/** 일차 선택 탭. 탭을 누르면 해당 일차로 이동하고, 길게 누르면 그 일차를 삭제한다. */
export function DayTabs({
  counts,
  active,
  canAdd,
  disabled,
  onSelect,
  onAdd,
  onRemove,
}: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled"
    >
      {counts.map((count, index) => {
        const selected = index === active;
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

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  tabSelected: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  tabTextSelected: { color: 'white' },
  add: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#9ca3af',
  },
  addText: { fontSize: 13, color: '#6b7280' },
});