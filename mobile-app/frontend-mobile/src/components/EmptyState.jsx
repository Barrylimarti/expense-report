import { StyleSheet, Text, View } from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';
import { useTheme } from '../context/ThemeContext';

export default function EmptyState({ title, subtitle, icon = 'inbox' }) {
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <FontAwesomeFreeSolid name={icon} size={48} color={colors.border} />
      <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  title: { fontWeight: '800', fontSize: 17, textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', maxWidth: 260, lineHeight: 20 },
});
