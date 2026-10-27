import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
      <Text style={styles.title}>장소 검색</Text>
      <Text style={styles.muted}>검색 기능은 다음 단계에서 구현합니다.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, backgroundColor: 'white' },
  title: { fontSize: 22, fontWeight: '700', marginBottom: 8 },
  muted: { fontSize: 14, color: '#6b7280' },
});