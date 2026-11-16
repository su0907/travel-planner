import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PeriodCalendar } from '@/components/period-calendar';
import { PlacePickerModal } from '@/components/place-picker-modal';
import { TimeRow } from '@/components/time-row';
import { ACCENT, BORDER, MUTED, TEXT } from '@/constants/palette';
import type { Place } from '@/lib/api';
import { addDaysToDate, tomorrow } from '@/lib/schedule';

const DEFAULT_ARRIVAL = '12:00';
const DEFAULT_DEPARTURE = '18:00';

/** 공항 도착 후 첫 일정까지의 여유 시간 선택지(분) */
const ARRIVAL_BUFFER_OPTIONS = [0, 30, 60, 90, 120, 180];
/** 공항 출발 전에 일정을 끝내야 하는 여유 시간 선택지(분) */
const DEPARTURE_BUFFER_OPTIONS = [60, 120, 180, 240, 300];

/** 90 → "1시간 30분", 0 → "바로" */
function bufferLabel(minutes: number): string {
  if (minutes === 0) return '바로';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

type BufferChipsProps = {
  options: number[];
  value: number;
  onChange: (minutes: number) => void;
};

/** 여유 시간을 고르는 작은 버튼 줄 */
function BufferChips({ options, value, onChange }: BufferChipsProps) {
  // 저장된 값이 선택지에 없으면(다른 버전에서 바뀐 경우) 그 값도 보여 준다.
  const all = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <View style={styles.chips}>
      {all.map((minutes) => {
        const selected = minutes === value;
        return (
          <Pressable
            key={minutes}
            style={[styles.chip, selected && styles.chipSelected]}
            onPress={() => onChange(minutes)}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
              {bufferLabel(minutes)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type TripSettings = {
  startDate: string;
  endDate: string;
  arrivalTime: string | null;
  departureTime: string | null;
  dayStartTime: string;
  arrivalBufferMinutes: number;
  departureBufferMinutes: number;
  /** 공항. 정하지 않았으면 null */
  airport: Place | null;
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
  arrivalBufferMinutes: number;
  departureBufferMinutes: number;
  airport: Place | null;
  /** 목적지 이름(공항 검색어를 미리 채우는 데 쓴다). 없으면 null */
  destination: string | null;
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
  arrivalBufferMinutes,
  departureBufferMinutes,
  airport,
  destination,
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
  const [draftArrivalBuffer, setDraftArrivalBuffer] = useState(arrivalBufferMinutes);
  const [draftDepartureBuffer, setDraftDepartureBuffer] = useState(departureBufferMinutes);
  const [draftAirport, setDraftAirport] = useState<Place | null>(airport);
  const [pickerOpen, setPickerOpen] = useState(false);

  // 열릴 때마다 지금 설정으로 되돌린다(기간이 없으면 내일 하루로 시작한다).
  useEffect(() => {
    if (!visible) return;
    const start = startDate ?? tomorrow();
    setDraftStart(start);
    setDraftEnd(startDate === null ? start : addDaysToDate(start, dayCount - 1));
    setDraftArrival(arrivalTime);
    setDraftDeparture(departureTime);
    setDraftDayStart(dayStartTime);
    setDraftArrivalBuffer(arrivalBufferMinutes);
    setDraftDepartureBuffer(departureBufferMinutes);
    setDraftAirport(airport);
    setPickerOpen(false);
  }, [
    visible,
    startDate,
    dayCount,
    arrivalTime,
    departureTime,
    dayStartTime,
    arrivalBufferMinutes,
    departureBufferMinutes,
    airport,
  ]);

  const save = () =>
    onSave({
      startDate: draftStart,
      endDate: draftEnd,
      arrivalTime: draftArrival,
      departureTime: draftDeparture,
      dayStartTime: draftDayStart,
      arrivalBufferMinutes: draftArrivalBuffer,
      departureBufferMinutes: draftDepartureBuffer,
      airport: draftAirport,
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
            label="공항 도착 시각 (1일차 · 현지 시각)"
            help="목적지 현지 시각으로 넣어 주세요. 1일차는 이 시각에 아래 여유 시간을 더한 뒤부터 일정을 짜요."
            value={draftArrival}
            fallback={DEFAULT_ARRIVAL}
            optional
            onChange={setDraftArrival}
          />
          {draftArrival !== null && (
            <View style={styles.bufferBlock}>
              <Text style={styles.bufferLabel}>도착 후 여유 시간</Text>
              <Text style={styles.help}>
                {draftAirport
                  ? '입국 수속에 쓰는 시간이에요. 공항에서 첫 장소까지 이동 시간은 따로 계산해요.'
                  : '입국 수속과 이동에 쓰는 시간이에요.'}
              </Text>
              <BufferChips
                options={ARRIVAL_BUFFER_OPTIONS}
                value={draftArrivalBuffer}
                onChange={setDraftArrivalBuffer}
              />
            </View>
          )}
          <TimeRow
            label="공항 출발 시각 (마지막 날 · 현지 시각)"
            help="목적지 현지 시각으로 넣어 주세요. 마지막 날은 이 시각에서 아래 여유 시간을 뺀 때까지 끝나는지 확인해요."
            value={draftDeparture}
            fallback={DEFAULT_DEPARTURE}
            optional
            onChange={setDraftDeparture}
          />
          {draftDeparture !== null && (
            <View style={styles.bufferBlock}>
              <Text style={styles.bufferLabel}>출발 전 여유 시간</Text>
              <Text style={styles.help}>
                {draftAirport
                  ? '공항에 미리 도착해 있어야 하는 시간이에요. 공항까지 이동 시간은 따로 계산해요.'
                  : '공항에 미리 도착해 있어야 하는 시간이에요.'}
              </Text>
              <BufferChips
                options={DEPARTURE_BUFFER_OPTIONS}
                value={draftDepartureBuffer}
                onChange={setDraftDepartureBuffer}
              />
            </View>
          )}

          {(draftArrival !== null || draftDeparture !== null) && (
            <View style={styles.airportRow}>
              <View style={styles.airportText}>
                <Text style={styles.label}>공항 (선택)</Text>
                <Text style={styles.help}>
                  {draftAirport
                    ? `${draftAirport.name}\n지정하면 공항에서 첫 장소까지, 마지막 장소에서 공항까지 이동 시간을 계산해요. 여유 시간은 입국 수속·공항 대기만 정해 주세요(예: 도착 후 1시간, 출발 전 2시간).`
                    : '지정하면 공항에서 첫 장소까지, 마지막 장소에서 공항까지 이동 시간을 계산해요. 지정하지 않으면 위 여유 시간만으로 계산해요.'}
                </Text>
              </View>
              <Pressable style={styles.airportButton} onPress={() => setPickerOpen(true)}>
                <Text style={styles.airportButtonText}>{draftAirport ? '변경' : '지정'}</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.divider} />

          <TimeRow
            label="하루 시작 시각"
            help="매일 첫 장소에 도착하는 시각이에요. 공항·숙소를 지정한 날은 거기서 출발하는 시각이에요. 앱을 닫으면 09:00으로 돌아가요. 공항 여유 시간도 앱을 닫으면 기본값으로 돌아가요."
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

        <PlacePickerModal
          visible={pickerOpen}
          title="공항 선택"
          help="도착·출발하는 공항을 검색해 골라 주세요."
          defaultQuery={`${destination ?? ''} 공항`.trim()}
          currentName={draftAirport?.name ?? null}
          onClose={() => setPickerOpen(false)}
          onPick={(place) => {
            setDraftAirport(place);
            setPickerOpen(false);
          }}
          onClear={() => {
            setDraftAirport(null);
            setPickerOpen(false);
          }}
        />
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
  airportRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  airportText: { flex: 1 },
  airportButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: ACCENT,
  },
  airportButtonText: { color: 'white', fontSize: 13, fontWeight: '700' },
  bufferBlock: { marginBottom: 8, paddingLeft: 12 },
  bufferLabel: { fontSize: 14, fontWeight: '600', color: TEXT },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: 'white',
  },
  chipSelected: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipText: { fontSize: 13, color: TEXT },
  chipTextSelected: { color: 'white', fontWeight: '700' },
  bottomButton: {
    marginTop: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
  },
  bottomButtonText: { color: 'white', fontSize: 16, fontWeight: '700' },
});