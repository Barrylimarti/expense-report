import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, FlatList, LayoutAnimation, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, UIManager, View } from 'react-native';

if (Platform.OS === 'android') {
  UIManager.setLayoutAnimationEnabledExperimental?.(true);
}
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';

import { createExpense, deleteExpense, fetchExpenses } from '../api/expenses';
import { splitwiseAuthorizeUrl, splitwiseFriends, splitwiseGroups, splitwiseOAuthConfig, splitwiseStatus } from '../api/splitwise';
import { API_BASE_URL } from '../api/client';
import EmptyState from '../components/EmptyState';
import ExpenseFormModal from '../components/ExpenseFormModal';
import ExpenseItem from '../components/ExpenseItem';
import LoadingState from '../components/LoadingState';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const SW_PROMPT_KEY = 'splitwise_first_prompt_shown';

function getNow() {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

function parseQuery(url) {
  try {
    const parsed = Linking.parse(url);
    return parsed.queryParams || {};
  } catch { return {}; }
}

const STAT_ROWS = [
  { key: 'totalPaid',    icon: 'money-bill-wave',    label: 'Total Paid',   desc: 'All expenses this month',          color: 'danger' },
  { key: 'myShare',      icon: 'circle-user',        label: 'My Expense',   desc: 'Your total personal share',        color: 'textPrimary' },
  { key: 'spend',        icon: 'fire',               label: 'Actual Spend', desc: 'Spend excl. investments',          color: 'warning' },
  { key: 'toReceive',    icon: 'hand-holding-dollar', label: 'To Receive',  desc: 'Owed back from others',            color: 'success' },
  { key: 'investments',  icon: 'chart-line',         label: 'Investments',  desc: 'Investment category total',        color: 'accent' },
];

// Accordion stats panel
function StatsPanel({ stats, colors }) {
  const [open, setOpen] = useState(false);
  const rotateAnim = useRef(new Animated.Value(0)).current;

  const toggle = () => {
    LayoutAnimation.configureNext({
      duration: 260,
      create: { type: 'easeInEaseOut', property: 'opacity' },
      update: { type: 'easeInEaseOut' },
      delete: { type: 'easeInEaseOut', property: 'opacity' },
    });
    Animated.spring(rotateAnim, {
      toValue: open ? 0 : 1,
      useNativeDriver: true,
      tension: 80,
      friction: 10,
    }).start();
    setOpen((v) => !v);
  };

  const arrowRotation = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });

  return (
    <View style={[acc.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {/* Toggle row */}
      <Pressable style={acc.toggleRow} onPress={toggle}>
        <View style={acc.toggleLeft}>
          <FontAwesomeFreeSolid name="chart-pie" size={14} color={colors.accent} />
          <Text style={[acc.toggleLabel, { color: colors.textPrimary }]}>Month Overview</Text>
          <View style={[acc.totalBadge, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
            <Text style={[acc.totalBadgeText, { color: colors.accent }]}>{'₹' + stats.totalPaid.toFixed(0)}</Text>
          </View>
        </View>
        <Animated.View style={{ transform: [{ rotate: arrowRotation }] }}>
          <FontAwesomeFreeSolid name="chevron-down" size={13} color={colors.textMuted} />
        </Animated.View>
      </Pressable>

      {/* Expanded stat cards */}
      {open && (
        <View style={acc.cardList}>
          {STAT_ROWS.map((row) => {
            const color = colors[row.color] || colors.accent;
            const val = stats[row.key] ?? 0;
            const pct = stats.totalPaid > 0 ? Math.min(val / stats.totalPaid, 1) : 0;
            return (
              <View key={row.key} style={[acc.statCard, { borderColor: colors.border, borderLeftColor: color }]}>
                <View style={[acc.statIconBox, { backgroundColor: color + '22' }]}>
                  <FontAwesomeFreeSolid name={row.icon} size={16} color={color} />
                </View>
                <View style={acc.statBody}>
                  <Text style={[acc.statLabel, { color: colors.textPrimary }]}>{row.label}</Text>
                  <Text style={[acc.statDesc, { color: colors.textMuted }]}>{row.desc}</Text>
                  <View style={[acc.bar, { backgroundColor: colors.border }]}>
                    <View style={[acc.barFill, { width: (pct * 100) + '%', backgroundColor: color }]} />
                  </View>
                </View>
                <Text style={[acc.statValue, { color }]}>{'₹' + val.toFixed(0)}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const acc = StyleSheet.create({
  panel: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12 },
  toggleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  toggleLabel: { fontWeight: '800', fontSize: 14 },
  totalBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  totalBadgeText: { fontWeight: '900', fontSize: 12 },
  cardList: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  statCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderLeftWidth: 4, borderRadius: 12, padding: 12 },
  statIconBox: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  statBody: { flex: 1, gap: 3 },
  statLabel: { fontWeight: '800', fontSize: 13 },
  statDesc: { fontSize: 10 },
  bar: { height: 3, borderRadius: 99, overflow: 'hidden', marginTop: 2 },
  barFill: { height: '100%', borderRadius: 99 },
  statValue: { fontWeight: '900', fontSize: 15, minWidth: 60, textAlign: 'right' },
});

export default function ExpensesScreen() {
  const { auth } = useAuth();
  const { colors } = useTheme();
  const now = getNow();
  const rotateAnim = useRef(new Animated.Value(0)).current;

  const [year, setYear] = useState(now.year);
  const [month, setMonth] = useState(now.month);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const [swConnected, setSwConnected] = useState(false);
  const [swOauthEnabled, setSwOauthEnabled] = useState(false);
  const [swGroups, setSwGroups] = useState([]);
  const [swFriends, setSwFriends] = useState([]);
  const [swUserId, setSwUserId] = useState(null);

  const load = useCallback(async () => {
    if (!auth?.token) return;
    try {
      const [expensesData, swStatusData, swOauthData] = await Promise.all([
        fetchExpenses(auth.token, year, month),
        splitwiseStatus(auth.token),
        splitwiseOAuthConfig(),
      ]);
      setExpenses(expensesData);
      setSwConnected(Boolean(swStatusData.connected));
      setSwOauthEnabled(Boolean(swOauthData.oauth_enabled));
      if (swStatusData.splitwise_user?.id) setSwUserId(swStatusData.splitwise_user.id);

      if (swStatusData.connected) {
        const [groups, friends] = await Promise.all([
          splitwiseGroups(auth.token),
          splitwiseFriends(auth.token),
        ]);
        setSwGroups(groups);
        setSwFriends(friends);
      } else {
        setSwGroups([]);
        setSwFriends([]);
      }
    } catch (error) {
      Alert.alert('Error', String(error?.response?.data?.detail || 'Failed loading expenses'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [auth?.token, month, year]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  useEffect(() => {
    if (!auth?.token) return;
    async function maybePromptSplitwiseLogin() {
      if (!swOauthEnabled || swConnected) return;
      const alreadyPrompted = await AsyncStorage.getItem(SW_PROMPT_KEY);
      if (alreadyPrompted === '1') return;
      await AsyncStorage.setItem(SW_PROMPT_KEY, '1');
      Alert.alert(
        'Connect Splitwise',
        'Connect your Splitwise account to enable split sync while adding expenses.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Login', onPress: async () => {
            try {
              const data = await splitwiseAuthorizeUrl(auth.token);
              await Linking.openURL(data.url);
            } catch (error) {
              Alert.alert('Splitwise', String(error?.response?.data?.detail || 'Unable to start OAuth flow'));
            }
          }},
        ],
      );
    }
    maybePromptSplitwiseLogin();
  }, [auth?.token, swConnected, swOauthEnabled]);

  useEffect(() => {
    const handleUrl = ({ url }) => {
      const params = parseQuery(url);
      if (params.sw_connected) { Alert.alert('Splitwise', 'Successfully connected.'); load(); }
      if (params.sw_error) { Alert.alert('Splitwise', 'Connection failed: ' + params.sw_error); }
    };
    const sub = Linking.addEventListener('url', handleUrl);
    Linking.getInitialURL().then((url) => { if (url) handleUrl({ url }); });
    return () => sub.remove();
  }, [load]);

  const stats = useMemo(() => {
    const totalPaid = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const myShare = expenses.reduce((s, e) => s + Number(e.personal_amount || 0), 0);
    const toReceive = expenses.reduce((s, e) => s + Number(e.amount_to_receive || 0), 0);
    const investments = expenses
      .filter((e) => e.type === 'Investment')
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    // "Spend" = my personal share on non-investment items
    const spend = expenses
      .filter((e) => e.type !== 'Investment')
      .reduce((s, e) => s + Number(e.personal_amount || 0), 0);
    return { totalPaid, myShare, toReceive, investments, spend };
  }, [expenses]);

  const onRefresh = () => { setRefreshing(true); load(); };

  const onDelete = (expenseId) => {
    Alert.alert('Delete expense', 'This action cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          await deleteExpense(auth.token, expenseId);
          await load();
        } catch (error) {
          Alert.alert('Error', String(error?.response?.data?.detail || 'Delete failed'));
        }
      }},
    ]);
  };

  const onSubmit = async (payload) => {
    try {
      await createExpense(auth.token, payload);
      await load();
      return true;
    } catch (error) {
      Alert.alert('Error', String(error?.response?.data?.detail || 'Failed adding expense'));
      return false;
    }
  };

  const onRequireSplitwiseLogin = async () => {
    if (!swOauthEnabled) { Alert.alert('Splitwise', 'Splitwise OAuth is not configured on backend.'); return; }
    try {
      const data = await splitwiseAuthorizeUrl(auth.token);
      await Linking.openURL(data.url);
    } catch (error) {
      Alert.alert('Splitwise', String(error?.response?.data?.detail || 'Unable to start OAuth flow'));
    }
  };

  const exportExcel = async () => {
    try {
      const fileUri = FileSystem.cacheDirectory + 'expenses_' + year + '_' + String(month).padStart(2, '0') + '.xlsx';
      await FileSystem.downloadAsync(
        API_BASE_URL + '/expenses/export/' + year + '/' + month,
        fileUri,
        { headers: { Authorization: 'Bearer ' + auth.token } },
      );
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) { Alert.alert('Export complete', 'File saved at ' + fileUri); return; }
      await Sharing.shareAsync(fileUri, {
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    } catch { Alert.alert('Export failed', 'Could not export this month.'); }
  };

  const shiftMonth = (delta) => {
    const date = new Date(year, month - 1 + delta, 1);
    setYear(date.getFullYear());
    setMonth(date.getMonth() + 1);
  };

  if (loading) return <LoadingState label="Loading expenses…" />;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Month navigator */}
      <View style={styles.controls}>
        <Pressable onPress={() => shiftMonth(-1)} style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <FontAwesomeFreeSolid name="chevron-left" size={14} color={colors.accent} />
        </Pressable>
        <View style={styles.periodWrapper}>
          <Text style={[styles.periodLabel, { color: colors.textPrimary }]}>{MONTH_NAMES[month - 1]}</Text>
          <Text style={[styles.periodYear, { color: colors.textMuted }]}>{year}</Text>
        </View>
        <Pressable onPress={() => shiftMonth(1)} style={[styles.navBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <FontAwesomeFreeSolid name="chevron-right" size={14} color={colors.accent} />
        </Pressable>
      </View>

      {/* Accordion stats panel */}
      <StatsPanel stats={stats} colors={colors} />

      {/* Action buttons */}
      <View style={styles.topActions}>
        <Pressable style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={() => setFormOpen(true)}>
          <FontAwesomeFreeSolid name="plus" size={14} color="#fff" />
          <Text style={styles.actionBtnText}>Add Expense</Text>
        </Pressable>
        <Pressable style={[styles.exportBtn, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={exportExcel}>
          <FontAwesomeFreeSolid name="file-excel" size={14} color={colors.textPrimary} />
          <Text style={[styles.exportBtnText, { color: colors.textPrimary }]}>Export</Text>
        </Pressable>
      </View>

      {/* Expense list */}
      <FlatList
        data={expenses}
        keyExtractor={(item) => String(item.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        renderItem={({ item }) => <ExpenseItem item={item} onDelete={onDelete} />}
        contentContainerStyle={{ paddingBottom: 120, gap: 0 }}
        ListEmptyComponent={
          <EmptyState
            icon="receipt"
            title="No expenses yet"
            subtitle={'Add your first transaction for ' + MONTH_NAMES[month - 1] + '.'}
          />
        }
      />

      <ExpenseFormModal
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={onSubmit}
        splitwiseConnected={swConnected}
        splitwiseOauthEnabled={swOauthEnabled}
        splitwiseGroups={swGroups}
        splitwiseFriends={swFriends}
        splitwiseUserId={swUserId}
        onRequireSplitwiseLogin={onRequireSplitwiseLogin}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 14, gap: 10 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  periodWrapper: { alignItems: 'center' },
  periodLabel: { fontWeight: '900', fontSize: 18 },
  periodYear: { fontSize: 12 },
  navBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  topActions: { flexDirection: 'row', gap: 10 },
  actionBtn: { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 12 },
  actionBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  exportBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, paddingVertical: 12, borderWidth: 1 },
  exportBtnText: { fontWeight: '800', fontSize: 13 },
});
