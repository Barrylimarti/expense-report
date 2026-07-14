import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';

import { fetchDailySummary } from '../api/expenses';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function getNow() {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

function StatPill({ icon, label, value, color, colors }) {
  return (
    <View style={[pill.box, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <FontAwesomeFreeSolid name={icon} size={11} color={color} />
      <Text style={[pill.label, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[pill.value, { color }]}>{value}</Text>
    </View>
  );
}

const pill = StyleSheet.create({
  box: { flex: 1, borderRadius: 10, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center', gap: 2 },
  label: { fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.3, fontWeight: '700', textAlign: 'center' },
  value: { fontSize: 11, fontWeight: '900', textAlign: 'center' },
});

export default function DailySummaryScreen() {
  const { auth } = useAuth();
  const { colors } = useTheme();
  const now = getNow();
  const [year] = useState(now.year);
  const [month] = useState(now.month);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!auth?.token) return;
    setError(null);
    try {
      const data = await fetchDailySummary(auth.token, year, month);
      setRows(data);
    } catch (err) {
      const msg = err?.response?.data?.detail || err?.message || 'Unable to fetch daily summary';
      setError(String(msg));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [auth?.token, month, year]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const totalAmount = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0);
    const totalPersonal = rows.reduce((s, r) => s + Number(r.total_personal || 0), 0);
    const totalReceive = rows.reduce((s, r) => s + Number(r.total_to_receive || 0), 0);
    const txCount = rows.reduce((s, r) => s + Number(r.count || 0), 0);
    return { totalAmount, totalPersonal, totalReceive, txCount };
  }, [rows]);

  if (loading) return <LoadingState label="Loading daily summary…" />;

  if (error) {
    return (
      <View style={[styles.errorContainer, { backgroundColor: colors.bg }]}>
        <FontAwesomeFreeSolid name="triangle-exclamation" size={40} color={colors.danger} />
        <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>Failed to load</Text>
        <Text style={[styles.errorMsg, { color: colors.textMuted }]}>{error}</Text>
        <Pressable style={[styles.retryBtn, { backgroundColor: colors.accent }]} onPress={() => { setLoading(true); load(); }}>
          <FontAwesomeFreeSolid name="rotate-right" size={14} color="#fff" />
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Text style={[styles.heading, { color: colors.textPrimary }]}>{MONTH_NAMES[month - 1] + ' ' + year}</Text>

      {/* Summary pills */}
      <View style={styles.pillRow}>
        <StatPill icon="money-bill-wave" label="Total" value={'₹' + totals.totalAmount.toFixed(0)} color={colors.danger} colors={colors} />
        <StatPill icon="circle-user" label="My Share" value={'₹' + totals.totalPersonal.toFixed(0)} color={colors.textPrimary} colors={colors} />
        <StatPill icon="hand-holding-dollar" label="Receive" value={'₹' + totals.totalReceive.toFixed(0)} color={colors.success} colors={colors} />
        <StatPill icon="receipt" label="Txns" value={String(totals.txCount)} color={colors.accent} colors={colors} />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.date}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingBottom: 100, gap: 8 }}
        renderItem={({ item }) => (
          <View style={[styles.rowCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowHeader}>
              <View style={styles.dateRow}>
                <FontAwesomeFreeSolid name="calendar-day" size={13} color={colors.accent} />
                <Text style={[styles.date, { color: colors.textPrimary }]}>{item.date}</Text>
              </View>
              <View style={[styles.countBadge, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
                <Text style={[styles.countText, { color: colors.accent }]}>{item.count} txn{item.count !== 1 ? 's' : ''}</Text>
              </View>
            </View>
            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />
            <View style={styles.rowMeta}>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Total Paid</Text>
                <Text style={[styles.metaValue, { color: colors.danger }]}>{'₹' + Number(item.total_amount).toFixed(2)}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: colors.textMuted }]}>My Share</Text>
                <Text style={[styles.metaValue, { color: colors.textPrimary }]}>{'₹' + Number(item.total_personal).toFixed(2)}</Text>
              </View>
              <View style={styles.metaItem}>
                <Text style={[styles.metaLabel, { color: colors.textMuted }]}>To Receive</Text>
                <Text style={[styles.metaValue, { color: colors.success }]}>{'₹' + Number(item.total_to_receive).toFixed(2)}</Text>
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="calendar-xmark"
            title="No entries this month"
            subtitle={'Add expenses to see day-wise breakdown for ' + MONTH_NAMES[month - 1] + '.'}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 14, gap: 10 },
  heading: { fontWeight: '900', fontSize: 18 },
  pillRow: { flexDirection: 'row', gap: 8 },
  rowCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  date: { fontWeight: '800', fontSize: 14 },
  countBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  countText: { fontWeight: '700', fontSize: 11 },
  rowDivider: { height: 1 },
  rowMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  metaItem: { alignItems: 'center', gap: 2 },
  metaLabel: { fontSize: 11 },
  metaValue: { fontWeight: '700', fontSize: 13 },
  errorContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30 },
  errorTitle: { fontWeight: '900', fontSize: 18 },
  errorMsg: { fontSize: 13, textAlign: 'center', lineHeight: 20 },
  retryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  retryText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
