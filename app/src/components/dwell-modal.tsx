import React, { useEffect, useState, useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, type Colors } from '@/hooks/theme';


/** 체류 시간을 고를 수 있는 범위와 한 번에 바꾸는 단위(분) */
const MIN_DWELL = 15;
const MAX_DWELL = 720;
const STEP = 15;
const PRESETS = [30, 60, 90, 120, 180, 240];

/** 90 → "1시간 30분", 45 → "45분", 120 → "2시간" */
export function formatDwell(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

function clamp(minutes: number): number {
  return Math.min(MAX_DWELL, Math.max(MIN_DWELL, minutes));
}

type Props = {
  visible: boolean;
  placeName: string;
  /** 지금 적용 중인 체류 시간(분). 정하지 않았다면 기본값 */
  minutes: number;
  /** 정하지 않았을 때 쓰는 기본 체류 시간(분) */
  defaultMinutes: number;
  onClose: () => void;
  /** 고른 체류 시간(분). 기본값과 같으면 null(정하지 않은 상태)로 돌려준다. */
  onSave: (minutes: number | null) => void;
};

/** 한 장소에서 머무는 시간을 고르는 아래쪽 창. */
export function DwellModal({
  visible,
  placeName,
  minutes,
  defaultMinutes,
  onClose,
  onSave,
}: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(minutes);

  // 열릴 때마다 지금 값으로 되돌린다.
  useEffect(() => {
    if (visible) setDraft(minutes);
  }, [visible, minutes]);

  const save = () => onSave(draft === defaultMinutes ? null : draft);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.title} numberOfLines={1}>
            {placeName}
          </Text>
          <Text style={styles.help}>이 장소에서 머무는 시간이에요. 영업시간 확인에 쓰여요.</Text>

          <View style={styles.stepper}>
            <Pressable
              style={[styles.stepButton, draft <= MIN_DWELL && styles.disabled]}
              onPress={() => setDraft((d) => clamp(d - STEP))}
              disabled={draft <= MIN_DWELL}
            >
              <Text style={styles.stepText}>− {STEP}분</Text>
            </Pressable>
            <Text style={styles.value}>{formatDwell(draft)}</Text>
            <Pressable
              style={[styles.stepButton, draft >= MAX_DWELL && styles.disabled]}
              onPress={() => setDraft((d) => clamp(d + STEP))}
              disabled={draft >= MAX_DWELL}
            >
              <Text style={styles.stepText}>+ {STEP}분</Text>
            </Pressable>
          </View>

          <View style={styles.chips}>
            {PRESETS.map((preset) => {
              const selected = preset === draft;
              return (
                <Pressable
                  key={preset}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setDraft(preset)}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {formatDwell(preset)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            style={styles.resetButton}
            onPress={() => setDraft(defaultMinutes)}
            disabled={draft === defaultMinutes}
          >
            <Text style={[styles.resetText, draft === defaultMinutes && styles.disabled]}>
              기본값({formatDwell(defaultMinutes)})으로
            </Text>
          </Pressable>

          <View style={styles.buttons}>
            <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose}>
              <Text style={styles.cancelText}>취소</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.saveButton]} onPress={save}>
              <Text style={styles.saveText}>완료</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: c.bg,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  title: { fontSize: 17, fontWeight: '700', color: c.text },
  help: { fontSize: 12, color: c.muted, marginTop: 4, marginBottom: 16 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  stepButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
  },
  stepText: { fontSize: 14, fontWeight: '600', color: c.text },
  value: { fontSize: 22, fontWeight: '800', color: c.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  chipSelected: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontSize: 13, color: c.text },
  chipTextSelected: { color: 'white', fontWeight: '700' },
  resetButton: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 12 },
  resetText: { fontSize: 13, fontWeight: '600', color: c.accent },
  disabled: { opacity: 0.4 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  cancelButton: { backgroundColor: c.surface },
  cancelText: { fontSize: 15, fontWeight: '600', color: c.text },
  saveButton: { backgroundColor: c.accent },
  saveText: { fontSize: 15, fontWeight: '700', color: 'white' },
});

