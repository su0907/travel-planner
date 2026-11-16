import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ACCENT, BORDER, MUTED, TEXT } from '@/constants/palette';
import type { Place } from '@/lib/api';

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
  /** 결과 줄을 누르면: 이 창을 닫고 지도에서 그 장소를 보여 준다 */
  onShowOnMap: (place: Place) => void;
  /** 담는 곳 안내(예: "2일차"). 일차가 하나뿐이면 "일정". */
  targetLabel: string;
};

/** 장소 검색 전체 화면. 열어 둔 채로 여러 곳을 연달아 담을 수 있다. */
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
}: Props) {
  const noResults = !searching && !error && searched && results.length === 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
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
              placeholderTextColor="#9ca3af"
              returnKeyType="search"
              onSubmitEditing={onSubmit}
              autoCorrect={false}
              autoFocus
            />
            {query.length > 0 && (
              <Pressable onPress={onClear} hitSlop={8}>
                <Text style={styles.clear}>✕</Text>
              </Pressable>
            )}
          </View>
          <Pressable style={styles.searchButton} onPress={onSubmit}>
            <Text style={styles.searchButtonText}>검색</Text>
          </Pressable>
        </View>

        {searching && (
          <View style={styles.center}>
            <ActivityIndicator />
          </View>
        )}

        {error && <Text style={styles.error}>{error}</Text>}

        {noResults && <Text style={styles.muted}>검색 결과가 없어요. 다른 이름으로 찾아 보세요.</Text>}

        {!searching && !error && !searched && (
          <Text style={styles.muted}>
            장소 이름을 입력해 검색해 보세요. 여러 곳을 이어서 담을 수 있고, 줄을 누르면 지도에서
            위치를 볼 수 있어요. 지도에서 장소를 직접 눌러 담을 수도 있어요.
          </Text>
        )}

        <FlatList
          data={results}
          keyExtractor={(p: Place) => p.placeId}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          renderItem={({ item }: { item: Place }) => {
            const added = isAdded(item.placeId);
            return (
              <View style={styles.row}>
                <Pressable style={styles.rowText} onPress={() => onShowOnMap(item)}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.address} numberOfLines={2}>
                    {item.address}
                  </Text>
                  <Text style={styles.viewMap}>지도에서 보기 ›</Text>
                </Pressable>
                <Pressable
                  style={[styles.addButton, added && styles.addButtonDone]}
                  onPress={() => onAdd(item)}
                  disabled={added}
                >
                  <Text style={[styles.addText, added && styles.addTextDone]}>
                    {added ? '담음' : '추가'}
                  </Text>
                </Pressable>
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'white', padding: 20 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerText: { flex: 1, paddingRight: 12 },
  title: { fontSize: 20, fontWeight: '700', color: TEXT },
  sub: { fontSize: 12, color: MUTED, marginTop: 2 },
  close: { fontSize: 15, fontWeight: '700', color: ACCENT },
  inputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },
  input: { flex: 1, fontSize: 15, color: TEXT },
  clear: { fontSize: 14, color: MUTED, paddingLeft: 8 },
  searchButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButtonText: { color: 'white', fontSize: 14, fontWeight: '600' },
  center: { paddingVertical: 20 },
  muted: { fontSize: 13, color: MUTED, lineHeight: 19, paddingVertical: 8 },
  error: { fontSize: 13, color: '#dc2626', paddingVertical: 8 },
  list: { paddingBottom: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
  },
  rowText: { flex: 1, paddingRight: 10 },
  name: { fontSize: 15, fontWeight: '600', color: TEXT, marginBottom: 2 },
  address: { fontSize: 12, color: MUTED },
  viewMap: { fontSize: 12, color: ACCENT, marginTop: 4 },
  addButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: ACCENT,
  },
  addButtonDone: { backgroundColor: '#e5e7eb' },
  addText: { color: 'white', fontSize: 13, fontWeight: '600' },
  addTextDone: { color: MUTED },
});
