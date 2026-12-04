import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React, { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useColors, useThemeMode, type Colors } from '@/hooks/theme';
import { parseTimeString, toTimeString } from '@/lib/schedule';

type Props = {
  label: string;
  help: string;
  value: string | null;
  /** 스위치를 켤 때 처음 들어갈 시각 */
  fallback: string;
  /** true 이면 스위치로 켜고 끈다. false 이면 항상 켜져 있다. */
  optional: boolean;
  onChange: (value: string | null) => void;
};

/** 시각 한 줄. 라벨과 설명, 시각 선택기, (선택 사항이면) 스위치. */
export function TimeRow({ label, help, value, fallback, optional, onChange }: Props) {
  const c = useColors();
  const { mode } = useThemeMode();
  const styles = useMemo(() => makeStyles(c), [c]);
  const enabled = value !== null;

  const handle = (_event: unknown, date: Date) => {
    onChange(toTimeString(date));
  };

  // 안드로이드의 시각 선택기는 화면에 놓는 부품이 아니라, 눌렀을 때 뜨는 시스템 창이다.
  const openAndroidPicker = () => {
    if (value === null) return;
    DateTimePickerAndroid.open({
      value: parseTimeString(value),
      mode: 'time',
      is24Hour: true,
      onValueChange: handle,
    });
  };

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.help}>{help}</Text>
      </View>
      {enabled && Platform.OS === 'ios' && (
        <DateTimePicker
          value={parseTimeString(value)}
          mode="time"
          display="compact"
          locale="ko-KR"
          minuteInterval={5}
          themeVariant={mode}
          accentColor={c.accent}
          textColor={c.text}
          onValueChange={handle}
        />
      )}
      {enabled && Platform.OS !== 'ios' && (
        <Pressable style={styles.timeButton} onPress={openAndroidPicker} accessibilityRole="button">
          <Text style={styles.timeText}>{value}</Text>
        </Pressable>
      )}
      {optional && (
        <Switch
          value={enabled}
          onValueChange={(on) => onChange(on ? fallback : null)}
          trackColor={{ true: c.accent }}
        />
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
    text: { flex: 1 },
    label: { fontSize: 15, fontWeight: '700', color: c.text },
    help: { fontSize: 12, color: c.muted, marginTop: 2, marginBottom: 8 },
    timeButton: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    timeText: { fontSize: 16, fontWeight: '700', color: c.text },
  });
