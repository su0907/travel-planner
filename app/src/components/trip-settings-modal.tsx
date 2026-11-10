import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PeriodCalendar } from '@/components/period-calendar';
import { TimeRow } from '@/components/time-row';
import { ACCENT, BORDER, MUTED, TEXT } from '@/constants/palette';
import { addDaysToDate, tomorrow } from '@/lib/schedule';

const DEFAULT_ARRIVAL = '12:00';
const DEFAULT_DEPARTURE = '18:00';

export type TripSettings = {
  startDate: string;
  endDate: string;
  arrivalTime: string | null;
  departureTime: string | null;
  dayStartTime: string;
};

type Props = {
  visible: boolean;
  /** 지금 정해 둔 시작 날짜(없으면 null) */
  startDate: string | null;
  /** 지금 일차 수. 시작 날짜가 있으면 이 수가 곧 여행 기간이다. */
  dayCount: number;
  arrivalTime: string | null;
  departureTime: string | null;
  dayStartTime: string;
  /** 영업시간 확인을 하려다 기간이 없어서 열린 경우, 완료 버튼 문구를 바꿔 안내한다. */
  askedForCheck: boolean;
  onClose: () => void;
  onSave: (settings: TripSettings) => void;
};

/** 여행 기간(달력에서 시작~종료), 공항 도착·출발 시각, 하루 시작 시각을 고치는 창. */
export function TripSettingsModal({
  visible,
  startDate,
  dayCount,
  arrivalTime,
  departureTime,
  dayStartTime,
  askedForCheck,
  onClose,
  onSave,
}: Props) {
  const [draftStart, setDraftStart] = useState(startDate ?? tomorrow());
  const [draftEnd, setDraftEnd] = useState(
    startDate === null ? tomorrow() : addDaysToDate(startDate, dayCount - 1),
  );
  const [draftArrival, setDraftArrival] = useState<string | null>(arrivalTime);
  const [draftDeparture, setDraftDeparture] = useState<string | null>(departureTime);
  const [draftDayStart, setDraftDayStart] = useState(dayStartTime);

  // 열릴 때마다 지금 설정으로 되돌린다(기간이 없으면 내일 하루로 시작한다).
  useEffect(() => {
    if (!visible) return;
    const start = startDate ?? tomorrow();
    setDraftStart(start);
    setDraftEnd(startDate === null ? start : addDaysToDate(start, dayCount - 1));
    setDraftArrival(arrivalTime);
    setDraftDeparture(departureTime);
    setDraftDayStart(dayStartTime);
  }, [visible, startDate, dayCount, arrivalTime, departureTime, dayStartTime]);

  const save = () =>
    onSave({
      startDate: draftStart,
      endDate: draftEnd,
      arrivalTime: draftArrival,
      departureTime: draftDeparture,
      dayStartTime: draftDayStart,
    });

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.cancel}>취소</Text>
          </Pressable>
          <Text style={styles.title}>여행 기간·시각</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.label}>여행 기간</Text>
          <Text style={styles.help}>
            시작일과 종료일을 차례로 눌러 주세요. 한 날만 누르면 당일 여행이에요.
          </Text>
          <PeriodCalendar
            start={draftStart}
            end={draftEnd}
            onChange={(s, e) => {
              setDraftStart(s);
              setDraftEnd(e);
            }}
          />

          <View style={styles.divider} />

          <TimeRow
            label="공항 도착 시각 (1일차)"
            help="목적지 현지 시각이에요. 입력하면 1일차는 이 시각 뒤부터 일정을 짜요."
            value={draftArrival}
            fallback={DEFAULT_ARRIVAL}
            optional
            onChange={setDraftArrival}
          />
          <TimeRow
            label="공항 출발 시각 (마지막 날)"
            help="목적지 현지 시각이에요. 입력하면 마지막 날은 출발 시각 전에 끝나도록 해요."
            value={draftDeparture}
            fallback={DEFAULT_DEPARTURE}
            optional
            onChange={setDraftDeparture}
          />

          <View style={styles.divider} />

          <TimeRow
            label="하루 시작 시각"
            help="매일 첫 장소에 도착하는 시각이에요. 앱을 닫으면 09:00으로 돌아가요."
            value={draftDayStart}
            fallback={draftDayStart}
            optional={false}
            onChange={(v) => {
              if (v !== null) setDraftDayStart(v);
            }}
          />

          <Pressable style={styles.bottomButton} onPress={save}>
            <Text style={styles.bottomButtonText}>{askedForCheck ? '확인하기' : '완료'}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'white' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
  },
  headerSpacer: { width: 30 },
  title: { fontSize: 17, fontWeight: '700', color: TEXT },
  cancel: { fontSize: 15, color: MUTED },
  body: { paddingHorizontal: 20, paddingVertical: 16, paddingBottom: 40 },
  label: { fontSize: 15, fontWeight: '700', color: TEXT },
  help: { fontSize: 12, color: MUTED, marginTop: 2, marginBottom: 8 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: BORDER,
    marginVertical: 16,
  },
  bottomButton: {
    marginTop: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
  },
  bottomButtonText: { color: 'white', fontSize: 16, fontWeight: '700' },
});