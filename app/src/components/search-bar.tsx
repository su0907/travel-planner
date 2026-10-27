import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { Place } from '@/lib/api';

type Props = {
  top: number;
  query: string;
  onChangeQuery: (text: string) => void;
  onSubmit: () => void;
  results: Place[];
  searching: boolean;
  error: string | null;
  searched: boolean;
  isAdded: (placeId: string) => boolean;
  onSelectResult: (place: Place) => void;
  onAdd: (place: Place) => void;
  onClose: () => void;
};

export function SearchBar({
  top,
  query,
  onChangeQuery,
  onSubmit,
  results,
  searching,
  error,
  searched,
  isAdded,
  onSelectResult,
  onAdd,
  onClose,
}: Props) {
  const showDropdown =
    searching || results.length > 0 || error !== null || (searched && results.length === 0);

  return (
    <View style={[styles.area, { top }]} pointerEvents="box-none">
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={onChangeQuery}
          placeholder="장소 검색 (예: 츄라우미 수족관)"
          placeholderTextColor="#9ca3af"
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          autoCorrect={false}
        />
        <Pressable style={styles.searchButton} onPress={onSubmit}>
          <Text style={styles.searchButtonText}>검색</Text>
        </Pressable>
      </View>

      {showDropdown && (
        <View style={styles.dropdown}>
          <View style={styles.dropdownHeader}>
            <Text style={styles.dropdownTitle}>검색 결과</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.link}>닫기</Text>
            </Pressable>
          </View>

          {searching && (
            <View style={styles.pad}>
              <ActivityIndicator />
            </View>
          )}

          {error && <Text style={styles.errorPad}>{error}</Text>}

          {!searching && !error && searched && results.length === 0 && (
            <Text style={styles.mutedPad}>검색 결과가 없습니다.</Text>
          )}

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={styles.list}
          >
            {results.map((p) => {
              const added = isAdded(p.placeId);
              return (
                <Pressable
                  key={p.placeId}
                  style={styles.resultRow}
                  onPress={() => onSelectResult(p)}
                >
                  <View style={styles.resultText}>
                    <Text style={styles.resultName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {p.address}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.addButton, added && styles.addButtonDone]}
                    onPress={() => onAdd(p)}
                    disabled={added}
                  >
                    <Text style={[styles.addText, added && styles.addTextDone]}>
                      {added ? '추가됨' : '추가'}
                    </Text>
                  </Pressable>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { position: 'absolute', left: 12, right: 12 },
  row: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  input: {
    flex: 1,
    height: 40,
    paddingHorizontal: 10,
    fontSize: 15,
    color: '#111827',
  },
  searchButton: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButtonText: { color: 'white', fontSize: 14, fontWeight: '600' },
  dropdown: {
    marginTop: 8,
    backgroundColor: 'white',
    borderRadius: 12,
    maxHeight: 280,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  dropdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  dropdownTitle: { fontSize: 14, fontWeight: '700' },
  list: { paddingHorizontal: 14 },
  link: { color: '#6b7280', fontSize: 13 },
  pad: { padding: 14 },
  mutedPad: { fontSize: 13, color: '#6b7280', padding: 14 },
  errorPad: { fontSize: 13, color: '#dc2626', padding: 14 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  resultText: { flex: 1, paddingRight: 10 },
  resultName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  muted: { fontSize: 12, color: '#6b7280' },
  addButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#1d4ed8',
  },
  addButtonDone: { backgroundColor: '#e5e7eb' },
  addText: { color: 'white', fontSize: 13, fontWeight: '600' },
  addTextDone: { color: '#6b7280' },
});