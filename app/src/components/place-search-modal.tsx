import React, { useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { Place } from '@/lib/api';
import { useColors, type Colors } from '@/hooks/theme';

/** 검색어가 비어 있을 때 보여 주는 분류 칩. 누르면 "목적지 + 분류"로 바로 검색한다. */
const CATEGORIES = ['맛집', '카페', '관광지', '쇼핑', '숙소'];

type Props = {
  visible: boolean;
  onClose: () => void;
  query: string;
  onChangeQuery: (text: string) => void;
  onSubmit: () => void;
  /** 검색어와 결과를 모두 비운다 */
  onClear: () => void;
  results: Place[];
  searching: boolean;
  error: string | null;
  searched: boolean;
  isAdded: (placeId: string) => boolean;
  onAdd: (place: Place) => void;
  /** 결과의 "지도에서 보기"를 누르면: 이 창을 닫고 지도에서 그 장소를 보여 준다 */
  onShowOnMap: (place: Place) => void;
  /** 담는 곳 안내(예: "전체"). 일차가 하나뿐이면 "일정". */
  targetLabel: string;
  /** 목적지 이름(분류 칩의 검색어에 쓴다). 없으면 null */
  destination: string | null;
  /** 최근 검색어 */
  recent: string[];
  /** 검색어를 이 글자로 바꾸고 바로 검색한다 */
  onSearchFor: (text: string) => void;
  onRemoveRecent: (text: string) => void;
  onClearRecent: () => void;
};

/**
 * 장소 검색 전체 화면. 열어 둔 채로 여러 곳을 연달아 담을 수 있다.
 * - 입력을 멈추면 자동으로 검색한다.
 * - 줄(또는 ＋)을 누르면 담는다. 지도에서 보려면 "지도에서 보기"를 누른다.
 * - 담은 곳 수는 아래 막대에 보이고, 막대의 "완료"로 닫는다.
 */
export function PlaceSearchModal({
  visible,
  onClose,
  query,
  onChangeQuery,
  onSubmit,
  onClear,
  results,
  searching,
  error,
  searched,
  isAdded,
  onAdd,
  onShowOnMap,
  targetLabel,
  destination,
  recent,
  onSearchFor,
  onRemoveRecent,
  onClearRecent,
}: Props) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  // 이 창을 연 뒤 새로 담은 곳 수
  const [addedCount, setAddedCount] = useState(0);
  useEffect(() => {
    if (visible) setAddedCount(0);
  }, [visible]);

  const handleAdd = (place: Place) => {
    if (isAdded(place.placeId)) return;
    onAdd(place);
    setAddedCount((count) => count + 1);
  };

  const hasQuery = query.trim().length > 0;
  const noResults = !searching && !error && searched && results.length === 0;
  const place = destination?.trim() ?? '';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>장소 검색</Text>
            <Text style={styles.sub}>{targetLabel}에 담아요</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>완료</Text>
          </Pressable>
        </View>

        <View style={styles.inputRow}>
          <View style={styles.inputBox}>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={onChangeQuery}
              placeholder="장소 이름 (예: 츄라우미 수족관)"
              placeholderTextColor={c.faint}
              returnKeyType="search"
              onSubmitEditing={onSubmit}
              autoCorrect={false}
              autoFocus
            />
            {searching && <ActivityIndicator size="small" style={styles.spinner} />}
            {hasQuery && (
              <Pressable onPress={onClear} hitSlop={8}>
                <Text style={styles.clear}>✕</Text>
              </Pressable>
            )}
          </View>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        {noResults && <Text style={styles.muted}>검색 결과가 없어요. 다른 이름으로 찾아 보세요.</Text>}

        {!hasQuery && (
          <View style={styles.suggest}>
            <Text style={styles.sectionTitle}>
              {place ? `${place}에서 찾아보기` : '분류로 찾아보기'}
            </Text>
            <View style={styles.chipRow}>
              {CATEGORIES.map((category) => (
                <Pressable
                  key={category}
                  style={styles.chip}
                  onPress={() => onSearchFor(`${place} ${category}`.trim())}
                >
                  <Text style={styles.chipText}>{category}</Text>
                </Pressable>
              ))}
            </View>

            {recent.length > 0 && (
              <>
                <View style={styles.recentHeader}>
                  <Text style={styles.sectionTitle}>최근 검색</Text>
                  <Pressable onPress={onClearRecent} hitSlop={8}>
                    <Text style={styles.recentClear}>전체 지우기</Text>
                  </Pressable>
                </View>
                {recent.map((item) => (
                  <View key={item} style={styles.recentRow}>
                    <Pressable style={styles.recentText} onPress={() => onSearchFor(item)}>
                      <Text style={styles.recentLabel} numberOfLines={1}>
                        {item}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => onRemoveRecent(item)} hitSlop={8}>
                      <Text style={styles.clear}>✕</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            )}

            <Text style={styles.muted}>
              입력을 멈추면 자동으로 검색해요. 지도에서 장소를 직접 눌러 담을 수도 있어요.
            </Text>
          </View>
        )}

        <FlatList
          style={styles.listArea}
          data={hasQuery ? results : []}
          keyExtractor={(p: Place) => p.placeId}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          renderItem={({ item }: { item: Place }) => {
            const added = isAdded(item.placeId);
            return (
              <View style={styles.row}>
                <Pressable
                  style={styles.rowText}
                  onPress={() => handleAdd(item)}
                  disabled={added}
                  accessibilityHint="누르면 일정에 담아요"
                >
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.address} numberOfLines={2}>
                    {item.address}
                  </Text>
                </Pressable>
                <Pressable style={styles.mapButton} onPress={() => onShowOnMap(item)} hitSlop={6}>
                  <Text style={styles.mapText}>지도</Text>
                </Pressable>
                <Pressable
                  style={[styles.addButton, added && styles.addButtonDone]}
                  onPress={() => handleAdd(item)}
                  disabled={added}
                  accessibilityLabel={added ? '담음' : '담기'}
                >
                  <Text style={[styles.addText, added && styles.addTextDone]}>{added ? '✓' : '＋'}</Text>
                </Pressable>
              </View>
            );
          }}
        />

        {addedCount > 0 && (
          <View style={styles.doneBar}>
            <Text style={styles.doneText}>
              {addedCount}곳을 {targetLabel}에 담았어요
            </Text>
            <Pressable style={styles.doneButton} onPress={onClose}>
              <Text style={styles.doneButtonText}>완료</Text>
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: c.bg, padding: 20 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerText: { flex: 1, paddingRight: 12 },
  title: { fontSize: 20, fontWeight: '700', color: c.text },
  sub: { fontSize: 12, color: c.muted, marginTop: 2 },
  close: { fontSize: 15, fontWeight: '700', color: c.accent },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
  },
  input: { flex: 1, fontSize: 15, color: c.text },
  spinner: { marginLeft: 6 },
  clear: { fontSize: 14, color: c.muted, paddingLeft: 8 },
  muted: { fontSize: 13, color: c.muted, lineHeight: 19, paddingVertical: 8 },
  error: { fontSize: 13, color: c.danger, paddingVertical: 8 },
  suggest: { paddingBottom: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: c.accentSoft,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: c.accent },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  recentClear: { fontSize: 12, color: c.muted, marginBottom: 8 },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  recentText: { flex: 1 },
  recentLabel: { fontSize: 15, color: c.text },
  listArea: { flex: 1 },
  list: { paddingBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowText: { flex: 1, paddingRight: 8 },
  name: { fontSize: 15, fontWeight: '600', color: c.text, marginBottom: 2 },
  address: { fontSize: 12, color: c.muted },
  mapButton: { paddingHorizontal: 8, paddingVertical: 6, marginRight: 4 },
  mapText: { fontSize: 12, color: c.muted },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonDone: { backgroundColor: c.border },
  addText: { color: 'white', fontSize: 18, fontWeight: '600' },
  addTextDone: { color: c.muted, fontSize: 16 },
  doneBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.successBg,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    marginTop: 8,
  },
  doneText: { fontSize: 14, fontWeight: '600', color: c.successText },
  doneButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: c.successFill,
  },
  doneButtonText: { color: 'white', fontSize: 13, fontWeight: '700' },
});

