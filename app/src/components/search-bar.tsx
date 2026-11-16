import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = {
  top: number;
  onPress: () => void;
};

/** 지도 위에 떠 있는 검색 입구. 누르면 검색 화면이 열린다(입력은 그 화면에서 한다). */
export function SearchBar({ top, onPress }: Props) {
  return (
    <View style={[styles.area, { top }]} pointerEvents="box-none">
      <Pressable
        style={styles.row}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="장소 검색 열기"
      >
        <Text style={styles.placeholder} numberOfLines={1}>
          장소 검색 (예: 츄라우미 수족관)
        </Text>
        <View style={styles.searchButton}>
          <Text style={styles.searchButtonText}>검색</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { position: 'absolute', left: 12, right: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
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
  placeholder: {
    flex: 1,
    height: 40,
    lineHeight: 40,
    paddingHorizontal: 10,
    fontSize: 15,
    color: '#9ca3af',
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
});
