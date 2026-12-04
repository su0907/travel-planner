import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { searchPlaces, type Place } from '@/lib/api';
import { useColors, type Colors } from '@/hooks/theme';

type Props = {
  visible: boolean;
  title: string;
  /** 제목 아래에 보여 줄 설명 */
  help?: string;
  /** 열 때 검색창에 미리 넣고 바로 검색할 말(예: "오키나와 호텔"). 비워 두면 검색하지 않는다. */
  defaultQuery: string;
  /** 지금 정해 둔 장소의 이름(있으면 "지금: ○○"로 보여 주고 "지정 안 함" 버튼을 쓸 수 있다) */
  currentName: string | null;
  onClose: () => void;
  onPick: (place: Place) => void;
  /** 지정을 없앤다 */
  onClear: () => void;
};

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/** 장소를 검색해 하나 고르는 창. 공항·숙소를 고를 때 쓴다. */
export function PlacePickerModal({
  visible,
  title,
  help,
  defaultQuery,
  currentName,
  onClose,
  onPick,
  onClear,
}: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const requestId = useRef(0);

  const run = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const found = await searchPlaces(trimmed);
      if (id !== requestId.current) return;
      setResults(found);
      setSearched(true);
    } catch (e) {
      if (id !== requestId.current) return;
      setError(errorMessage(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  // 열릴 때마다 처음 상태로 돌리고, 미리 넣을 말이 있으면 바로 검색한다.
  useEffect(() => {
    if (!visible) {
      requestId.current += 1;
      return;
    }
    setQuery(defaultQuery);
    setResults([]);
    setError(null);
    setSearched(false);
    setLoading(false);
    if (defaultQuery.trim()) void run(defaultQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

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
            <Text style={styles.cancel}>닫기</Text>
          </Pressable>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.body}>
          {help ? <Text style={styles.help}>{help}</Text> : null}

          {currentName !== null && (
            <View style={styles.currentRow}>
              <Text style={styles.current} numberOfLines={1}>
                지금: {currentName}
              </Text>
              <Pressable onPress={onClear} hitSlop={8}>
                <Text style={styles.clear}>지정 안 함</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.searchRow}>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="장소 이름을 검색해 주세요"
              returnKeyType="search"
              onSubmitEditing={() => void run(query)}
              autoCorrect={false}
            />
            <Pressable
              style={[styles.searchButton, !query.trim() && styles.disabled]}
              onPress={() => void run(query)}
              disabled={!query.trim()}
            >
              <Text style={styles.searchButtonText}>검색</Text>
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} />}
          {error && <Text style={styles.error}>{error}</Text>}

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
            {results.map((place) => (
              <Pressable key={place.placeId} style={styles.row} onPress={() => onPick(place)}>
                <Text style={styles.name} numberOfLines={1}>
                  {place.name}
                </Text>
                <Text style={styles.address} numberOfLines={1}>
                  {place.address}
                </Text>
              </Pressable>
            ))}
            {searched && !loading && results.length === 0 && !error && (
              <Text style={styles.empty}>검색 결과가 없어요. 다른 이름으로 검색해 보세요.</Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  headerSpacer: { width: 30 },
  title: { fontSize: 17, fontWeight: '700', color: c.text },
  cancel: { fontSize: 15, color: c.muted },
  body: { flex: 1, paddingHorizontal: 20, paddingTop: 12 },
  help: { fontSize: 12, color: c.muted, marginBottom: 10 },
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  current: { flex: 1, fontSize: 13, fontWeight: '600', color: c.text, paddingRight: 8 },
  clear: { fontSize: 13, fontWeight: '700', color: c.danger },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: c.text,
  },
  searchButton: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: c.accent,
  },
  searchButtonText: { color: 'white', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.4 },
  loading: { marginVertical: 8 },
  error: { color: c.danger, fontSize: 13, marginBottom: 6 },
  list: { paddingBottom: 40 },
  row: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  name: { fontSize: 15, fontWeight: '600', color: c.text },
  address: { fontSize: 12, color: c.muted, marginTop: 2 },
  empty: { fontSize: 14, color: c.muted, paddingTop: 16 },
});

