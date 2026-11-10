import DateTimePicker from '@react-native-community/datetimepicker';
import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { ACCENT, MUTED, TEXT } from '@/constants/palette';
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
  const enabled = value !== null;

  const handle = (_event: unknown, date: Date) => {
    onChange(toTimeString(date));
  };

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.help}>{help}</Text>
      </View>
      {enabled && (
        <DateTimePicker
          value={parseTimeString(value)}
          mode="time"
          display="compact"
          locale="ko-KR"
          minuteInterval={5}
          themeVariant="light"
          accentColor={ACCENT}
          textColor={TEXT}
          onValueChange={handle}
        />
      )}
      {optional && (
        <Switch
          value={enabled}
          onValueChange={(on) => onChange(on ? fallback : null)}
          trackColor={{ true: ACCENT }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  text: { flex: 1 },
  label: { fontSize: 15, fontWeight: '700', color: TEXT },
  help: { fontSize: 12, color: MUTED, marginTop: 2, marginBottom: 8 },
});