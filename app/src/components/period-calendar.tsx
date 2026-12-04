import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Calendar, LocaleConfig } from 'react-native-calendars';

import { MAX_DAYS } from '@/lib/days';
import { addDaysToDate, daysBetween, nightsLabel, withWeekday } from '@/lib/schedule';
import { useColors, type Colors } from '@/hooks/theme';

LocaleConfig.locales.ko = {
  monthNames: ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
  monthNamesShort: ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
  dayNames: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
  dayNamesShort: ['일', '월', '화', '수', '목', '금', '토'],
  today: '오늘',
};
LocaleConfig.defaultLocale = 'ko';

type Props = {
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
};

/** 여행 기간을 달력에서 고른다. 첫 탭은 시작일, 두 번째 탭은 종료일. 한 날만 누르면 당일 여행. */
export function PeriodCalendar({ start, end, onChange }: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDayPress = (dateString: string) => {
    const choosingEnd = start === end && daysBetween(start, dateString) > 0;
    if (!choosingEnd) {
      onChange(dateString, dateString);
      setNotice(null);
      return;
    }
    if (daysBetween(start, dateString) + 1 > MAX_DAYS) {
      setNotice(`여행은 최대 ${MAX_DAYS}일까지 가능해요.`);
      return;
    }
    onChange(start, dateString);
    setNotice(null);
  };

  const marked: Record<
    string,
    { startingDay?: boolean; endingDay?: boolean; color: string; textColor: string }
  > = {};
  const span = daysBetween(start, end);
  for (let i = 0; i <= span; i++) {
    const edge = i === 0 || i === span;
    marked[addDaysToDate(start, i)] = {
      startingDay: i === 0,
      endingDay: i === span,
      color: edge ? c.accent : c.accentLine,
      textColor: edge ? 'white' : c.text,
    };
  }

  const count = span + 1;
  const summary =
    count === 1
      ? `${withWeekday(start)} · ${nightsLabel(count)}`
      : `${withWeekday(start)} ~ ${withWeekday(end)} · ${nightsLabel(count)}`;

  return (
    <View>
      <Calendar
        key={c.bg}
        firstDay={0}
        markingType="period"
        markedDates={marked}
        onDayPress={(day) => handleDayPress(day.dateString)}
        current={start}
        enableSwipeMonths
        theme={{
          calendarBackground: c.bg,
          dayTextColor: c.text,
          textDisabledColor: c.line,
          monthTextColor: c.text,
          arrowColor: c.accent,
          todayTextColor: c.accent,
          textSectionTitleColor: c.muted,
          textMonthFontWeight: '700',
        }}
      />
      <Text style={styles.summary}>{summary}</Text>
      {notice !== null && <Text style={styles.notice}>{notice}</Text>}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  summary: { marginTop: 10, fontSize: 14, fontWeight: '700', color: c.accent, textAlign: 'center' },
  notice: { marginTop: 4, fontSize: 12, color: c.warn, textAlign: 'center' },
});
