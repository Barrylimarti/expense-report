import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';
import { useTheme } from '../context/ThemeContext';

const TYPE_ICONS = {
  Grocery: 'cart-shopping', Travel: 'plane', Food: 'burger', Dineout: 'utensils',
  Shopping: 'bag-shopping', Extra: 'bolt', Investment: 'chart-line', Bills: 'file-invoice-dollar',
  Trip: 'tent', Rent: 'house',
};

export default function ExpenseItem({ item, onDelete }) {
  const { colors } = useTheme();
  const icon = TYPE_ICONS[item.type] || 'receipt';

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <View style={[styles.iconBadge, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
          <FontAwesomeFreeSolid name={icon} size={18} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.type, { color: colors.textPrimary }]}>{item.type}</Text>
          <View style={styles.dateRow}>
            <FontAwesomeFreeSolid name="calendar" size={10} color={colors.textMuted} />
            <Text style={[styles.date, { color: colors.textMuted }]}>{item.date}</Text>
          </View>
        </View>
        <View style={styles.amountCol}>
          <Text style={[styles.amount, { color: colors.accent }]}>₹{Number(item.amount).toFixed(2)}</Text>
          <Text style={[styles.amountLabel, { color: colors.textMuted }]}>Total</Text>
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.metaGrid}>
        <View style={styles.metaItem}>
          <FontAwesomeFreeSolid name="circle-user" size={10} color={colors.textMuted} />
          <Text style={[styles.metaLabel, { color: colors.textMuted }]}>My Share</Text>
          <Text style={[styles.metaValue, { color: colors.textPrimary }]}>₹{Number(item.personal_amount).toFixed(2)}</Text>
        </View>
        <View style={styles.metaItem}>
          <FontAwesomeFreeSolid name="hand-holding-dollar" size={10} color={colors.success} />
          <Text style={[styles.metaLabel, { color: colors.textMuted }]}>To Receive</Text>
          <Text style={[styles.metaValue, { color: colors.success }]}>₹{Number(item.amount_to_receive).toFixed(2)}</Text>
        </View>
        <View style={styles.metaItem}>
          <FontAwesomeFreeSolid name="users" size={10} color={colors.textMuted} />
          <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Split</Text>
          <Text style={[styles.metaValue, { color: colors.textPrimary }]}>1 / {item.split_count}</Text>
        </View>
      </View>

      {item.description ? (
        <View style={styles.descRow}>
          <FontAwesomeFreeSolid name="note-sticky" size={11} color={colors.textMuted} />
          <Text style={[styles.description, { color: colors.textMuted }]}>{item.description}</Text>
        </View>
      ) : null}

      {item.split_title ? (
        <View style={styles.descRow}>
          <FontAwesomeFreeSolid name="link" size={11} color={colors.accent} />
          <Text style={[styles.splitTitle, { color: colors.accent }]}>{item.split_title}</Text>
        </View>
      ) : null}

      <Pressable onPress={() => onDelete(item.id)} style={[styles.deleteBtn, { backgroundColor: colors.danger + '18', borderColor: colors.danger }]}>
        <FontAwesomeFreeSolid name="trash" size={12} color={colors.danger} />
        <Text style={[styles.deleteText, { color: colors.danger }]}>Delete</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 8, gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBadge: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  type: { fontSize: 15, fontWeight: '800' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  date: { fontSize: 12 },
  amountCol: { alignItems: 'flex-end' },
  amount: { fontWeight: '900', fontSize: 17 },
  amountLabel: { fontSize: 11 },
  divider: { height: 1 },
  metaGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  metaItem: { alignItems: 'center', gap: 2 },
  metaLabel: { fontSize: 10 },
  metaValue: { fontWeight: '700', fontSize: 13 },
  descRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  description: { fontSize: 13 },
  splitTitle: { fontSize: 12, fontWeight: '600' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'flex-end', borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  deleteText: { fontWeight: '700', fontSize: 12 },
});
