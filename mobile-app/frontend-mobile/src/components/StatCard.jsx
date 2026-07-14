import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

export default function StatCard({ label, value, sub, tone = 'accent', icon }) {
  const { colors } = useTheme();
  const color = {
    accent: colors.accent,
    success: colors.success,
    warning: colors.warning,
    danger: colors.danger,
  }[tone] || colors.accent;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderTopColor: color }]}>
      <View style={styles.labelRow}>
        {icon ? <Text style={styles.icon}>{icon}</Text> : null}
        <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
      </View>
      <Text style={[styles.value, { color }]}>{value}</Text>
      {sub ? <Text style={[styles.sub, { color: colors.textMuted }]}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: '47%', borderWidth: 1, borderTopWidth: 2, borderRadius: 12, padding: 14, gap: 4 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { fontSize: 14 },
  label: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '700' },
  value: { fontSize: 18, fontWeight: '900' },
  sub: { fontSize: 11 },
});
