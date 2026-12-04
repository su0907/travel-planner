import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PeriodCalendar } from '@/components/period-calendar';
import { TimeRow } from '@/components/time-row';
import { useTrip } from '@/hooks/trip-context';
import { CITIES } from '@/lib/cities';
import { nightsLabel, tomorrow, daysBetween } from '@/lib/schedule';
import { useColors, type Colors } from '@/hooks/theme';

const STEP_TITLES = ['어디로 가세요?', '언제 가세요?', '항공 시각이 정해졌나요?'];
const LAST_STEP = STEP_TITLES.length - 1;
const DEFAULT_ARRIVAL = '12:00';
const DEFAULT_DEPARTURE = '18:00';

/** 새 여행을 만드는 단계별 화면: 목적지 → 기간 → 항공 시각(선택). */
export default function NewTripScreen() {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const itinerary = useTrip();
  const { city } = useLocalSearchParams<{ city?: string }>();

  const [step, setStep] = useState(0);
  const [destination, setDestination] = useState(city ?? '');
  const [start, setStart] = useState(tomorrow());
  const [end, setEnd] = useState(tomorrow());
  const [arrival, setArrival] = useState<string | null>(null);
  const [departure, setDeparture] = useState<string | null>(null);

  const canNext = step !== 0 || destination.trim().length > 0;
  const dayCount = daysBetween(start, end) + 1;

  const next = () => {
    if (!canNext) return;
    if (step < LAST_STEP) {
      setStep(step + 1);
      return;
    }
    itinerary.startNewTrip({
      destination: destination.trim(),
      startDate: start,
      endDate: end,
      arrivalTime: arrival,
      departureTime: departure,
    });
    router.replace('/trip/edit');
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.top}>
        <View style={styles.progress}>
          {STEP_TITLES.map((_, i) => (
            <View key={i} style={[styles.bar, i <= step && styles.barOn]} />
          ))}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={styles.close}>닫기</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{STEP_TITLES[step]}</Text>

        {step === 0 && (
          <>
            <TextInput
              style={styles.input}
              value={destination}
              onChangeText={setDestination}
              placeholder="도시 이름 (예: 오키나와)"
              placeholderTextColor={c.faint}
              returnKeyType="next"
              onSubmitEditing={next}
              autoFocus={!city}
            />
            <View style={styles.chips}>
              {CITIES.map((city) => {
                const selected = destination.trim() === city.name;
                return (
                  <Pressable
                    key={city.name}
                    style={[styles.chip, selected && styles.chipOn]}
                    onPress={() => setDestination(city.name)}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextOn]}>
                      {city.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.help}>
              시작일과 종료일을 차례로 눌러 주세요. 한 날만 누르면 당일 여행이에요.
            </Text>
            <PeriodCalendar
              start={start}
              end={end}
              onChange={(s, e) => {
                setStart(s);
                setEnd(e);
              }}
            />
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.help}>
              목적지 현지 시각으로 입력해 주세요. 정하지 않았다면 그냥 넘어가도 돼요.
            </Text>
            <TimeRow
              label="공항 도착 시각 (1일차)"
              help="첫날은 이 시각 뒤부터 일정을 짜요."
              value={arrival}
              fallback={DEFAULT_ARRIVAL}
              optional
              onChange={setArrival}
            />
            <TimeRow
              label="공항 출발 시각 (마지막 날)"
              help="마지막 날은 출발 시각 전에 끝나도록 해요."
              value={departure}
              fallback={DEFAULT_DEPARTURE}
              optional
              onChange={setDeparture}
            />
            <View style={styles.summary}>
              <Text style={styles.summaryText}>
                {destination.trim()} · {nightsLabel(dayCount)}
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        {step > 0 && (
          <Pressable style={styles.back} onPress={() => setStep(step - 1)}>
            <Text style={styles.backText}>이전</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.next, !canNext && styles.nextDisabled]}
          onPress={next}
          disabled={!canNext}
        >
          <Text style={styles.nextText}>{step === LAST_STEP ? '여행 만들기' : '다음'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  progress: { flexDirection: 'row', gap: 6, flex: 1, marginRight: 20 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.border },
  barOn: { backgroundColor: c.accent },
  close: { fontSize: 15, color: c.muted },
  body: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 },
  title: { fontSize: 26, fontWeight: '800', color: c.text, marginBottom: 16 },
  help: { fontSize: 13, color: c.muted, marginBottom: 12, lineHeight: 19 },
  input: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 17,
    color: c.text,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: c.surface,
  },
  chipOn: { backgroundColor: c.accent },
  chipText: { fontSize: 14, color: c.text, fontWeight: '600' },
  chipTextOn: { color: 'white' },
  summary: {
    marginTop: 20,
    padding: 14,
    borderRadius: 12,
    backgroundColor: c.surface,
    alignItems: 'center',
  },
  summaryText: { fontSize: 15, fontWeight: '700', color: c.text },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  back: {
    paddingHorizontal: 22,
    paddingVertical: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    justifyContent: 'center',
  },
  backText: { fontSize: 16, fontWeight: '600', color: c.text },
  next: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 12,
    backgroundColor: c.accent,
    alignItems: 'center',
  },
  nextDisabled: { opacity: 0.4 },
  nextText: { color: 'white', fontSize: 16, fontWeight: '700' },
});
