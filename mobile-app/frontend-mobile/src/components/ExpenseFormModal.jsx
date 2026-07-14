import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';
import { useTheme } from '../context/ThemeContext';

const EXPENSE_TYPES = [
  { label: 'Grocery', value: 'Grocery', icon: 'cart-shopping' },
  { label: 'Travel', value: 'Travel', icon: 'plane' },
  { label: 'Food', value: 'Food', icon: 'burger' },
  { label: 'Dineout', value: 'Dineout', icon: 'utensils' },
  { label: 'Shopping', value: 'Shopping', icon: 'bag-shopping' },
  { label: 'Extra', value: 'Extra', icon: 'bolt' },
  { label: 'Investment', value: 'Investment', icon: 'chart-line' },
  { label: 'Bills', value: 'Bills', icon: 'file-invoice-dollar' },
  { label: 'Trip', value: 'Trip', icon: 'tent' },
  { label: 'Rent', value: 'Rent', icon: 'house' },
];

const MONTH_NAMES_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m - 1, day: d }; // month is 0-indexed
}

function partsToIso({ year, month, day }) {
  return year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

// ── Custom calendar picker (renders as a nested Modal inside parent Modal) ───
function CalendarModal({ visible, value, onConfirm, onCancel, colors }) {
  const [sel, setSel] = useState(() => parseIso(value || todayIso()));

  useEffect(() => {
    if (visible) setSel(parseIso(value || todayIso()));
  }, [visible, value]);

  const totalDays = daysInMonth(sel.year, sel.month);
  const firstWeekday = new Date(sel.year, sel.month, 1).getDay();
  const today = parseIso(todayIso());

  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(d);

  const prevMonth = () =>
    setSel((s) => s.month === 0 ? { year: s.year - 1, month: 11, day: 1 } : { ...s, month: s.month - 1, day: 1 });
  const nextMonth = () =>
    setSel((s) => s.month === 11 ? { year: s.year + 1, month: 0, day: 1 } : { ...s, month: s.month + 1, day: 1 });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={[cal.overlay]} onPress={onCancel}>
        <Pressable style={[cal.container, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => {}}>
          {/* Nav row */}
          <View style={cal.navRow}>
            <Pressable onPress={prevMonth} style={[cal.navBtn, { backgroundColor: colors.cardElevated }]}>
              <FontAwesomeFreeSolid name="chevron-left" size={13} color={colors.accent} />
            </Pressable>
            <Text style={[cal.monthTitle, { color: colors.textPrimary }]}>
              {MONTH_NAMES_SHORT[sel.month]} {sel.year}
            </Text>
            <Pressable onPress={nextMonth} style={[cal.navBtn, { backgroundColor: colors.cardElevated }]}>
              <FontAwesomeFreeSolid name="chevron-right" size={13} color={colors.accent} />
            </Pressable>
          </View>

          {/* Weekday labels */}
          <View style={cal.weekRow}>
            {['Su','Mo','Tu','We','Th','Fr','Sa'].map((d) => (
              <Text key={d} style={[cal.weekLabel, { color: colors.textMuted }]}>{d}</Text>
            ))}
          </View>

          {/* Day grid */}
          <View style={cal.grid}>
            {cells.map((day, idx) => {
              const isSelected = day === sel.day;
              const isToday = day && today.day === day && today.month === sel.month && today.year === sel.year;
              return (
                <Pressable
                  key={idx}
                  style={[
                    cal.dayCell,
                    isSelected && { backgroundColor: colors.accent },
                    isToday && !isSelected && { borderWidth: 1, borderColor: colors.accent },
                  ]}
                  onPress={() => day && setSel((s) => ({ ...s, day }))}
                >
                  <Text style={[
                    cal.dayText,
                    { color: isSelected ? '#fff' : colors.textPrimary },
                    !day && { opacity: 0 },
                  ]}>
                    {day || '.'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Buttons */}
          <View style={cal.btnRow}>
            <Pressable style={[cal.cancelBtn, { borderColor: colors.border }]} onPress={onCancel}>
              <Text style={[cal.cancelText, { color: colors.textMuted }]}>Cancel</Text>
            </Pressable>
            <Pressable style={[cal.confirmBtn, { backgroundColor: colors.accent }]} onPress={() => onConfirm(partsToIso(sel))}>
              <FontAwesomeFreeSolid name="check" size={13} color="#fff" />
              <Text style={cal.confirmText}>Confirm</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const cal = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  container: { borderRadius: 20, padding: 18, width: 320, borderWidth: 1 },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  navBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { fontWeight: '900', fontSize: 16 },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekLabel: { width: 40, textAlign: 'center', fontSize: 11, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  dayText: { fontSize: 13, fontWeight: '600' },
  btnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  cancelBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  cancelText: { fontWeight: '700', fontSize: 13 },
  confirmBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  confirmText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});

function DropdownSelect({ label, value, options, onSelect, placeholder, colors }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => String(o.value) === String(value));

  return (
    <>
      <Pressable style={[dd.trigger, { backgroundColor: colors.inputBg, borderColor: colors.border }]} onPress={() => setOpen(true)}>
        <Text style={selected ? [dd.valueText, { color: colors.textPrimary }] : [dd.placeholder, { color: colors.textMuted }]}>
          {selected ? selected.label : (placeholder || 'Select…')}
        </Text>
        <FontAwesomeFreeSolid name="chevron-down" size={12} color={colors.accent} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={dd.overlay} onPress={() => setOpen(false)}>
          <View style={[dd.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[dd.sheetTitle, { color: colors.textPrimary }]}>{label}</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {options.map((opt) => {
                const isActive = String(opt.value) === String(value);
                return (
                  <Pressable
                    key={opt.value}
                    style={[dd.option, isActive && { backgroundColor: colors.accentLight }]}
                    onPress={() => { onSelect(opt.value); setOpen(false); }}
                  >
                    <Text style={[dd.optionText, { color: isActive ? colors.accent : colors.textPrimary }, isActive && { fontWeight: '700' }]}>
                      {opt.label}
                    </Text>
                    {isActive && <FontAwesomeFreeSolid name="check" size={12} color={colors.accent} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

// ── Main component ──────────────────────────────────────────────────────────
export default function ExpenseFormModal({
  visible,
  onClose,
  onSubmit,
  splitwiseConnected,
  splitwiseOauthEnabled,
  splitwiseGroups,
  splitwiseFriends,
  splitwiseUserId,
  onRequireSplitwiseLogin,
}) {
  const { colors } = useTheme();

  const [date, setDate] = useState(todayIso()); // ISO string 'YYYY-MM-DD'
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('Grocery');
  const [description, setDescription] = useState('');
  const [splitTitle, setSplitTitle] = useState('');
  const [syncSplitwise, setSyncSplitwise] = useState(false);

  const [swMode, setSwMode] = useState('group');
  const [swGroupId, setSwGroupId] = useState('');
  const [swGroupMembers, setSwGroupMembers] = useState([]);
  const [swSelectedMembers, setSwSelectedMembers] = useState([]);
  const [swSelectedFriends, setSwSelectedFriends] = useState([]);
  const [swSplitType, setSwSplitType] = useState('equal');
  const [swUnequalShares, setSwUnequalShares] = useState({});
  const [myPaid, setMyPaid] = useState('');

  const isInvestment = type === 'Investment';
  const numericAmount = parseFloat(amount) || 0;
  const isoDate = date; // already ISO string

  useEffect(() => {
    if (!swGroupId) { setSwGroupMembers([]); setSwSelectedMembers([]); return; }
    const group = (splitwiseGroups || []).find((g) => String(g.id) === String(swGroupId));
    if (!group) { setSwGroupMembers([]); setSwSelectedMembers([]); return; }
    const others = (group.members || []).filter((m) => m.id !== splitwiseUserId);
    setSwGroupMembers(others);
    setSwSelectedMembers(others.map((m) => m.id));
  }, [swGroupId, splitwiseGroups, splitwiseUserId]);

  useEffect(() => {
    if (swSplitType !== 'unequal') return;
    setSwUnequalShares((prev) => {
      const keys = new Set([
        'me',
        ...(swMode === 'group' ? swSelectedMembers.map(String) : swSelectedFriends.map((f) => String(f.id))),
      ]);
      const next = {};
      keys.forEach((k) => { next[k] = Object.prototype.hasOwnProperty.call(prev, k) ? prev[k] : '0.00'; });
      return next;
    });
  }, [swSelectedMembers, swSelectedFriends, swMode, swSplitType]);

  const handleSplitTypeChange = (t) => {
    setSwSplitType(t);
    if (t === 'unequal' && numericAmount > 0) {
      const members = swMode === 'group' ? swSelectedMembers : swSelectedFriends.map((f) => f.id);
      const n = members.length + 1;
      const base = Math.floor((numericAmount * 100) / n) / 100;
      const mine = Math.round((numericAmount - base * (n - 1)) * 100) / 100;
      const shares = { me: mine.toFixed(2) };
      members.forEach((id) => { shares[String(id)] = base.toFixed(2); });
      setSwUnequalShares(shares);
    }
  };

  const toggleMember = (id) =>
    setSwSelectedMembers((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const toggleFriend = (friend) =>
    setSwSelectedFriends((prev) => {
      const exists = prev.find((f) => f.id === friend.id);
      return exists ? prev.filter((f) => f.id !== friend.id) : [...prev, friend];
    });

  const groupSplitCount = swSelectedMembers.length + 1;
  const friendSplitCount = swSelectedFriends.length + 1;
  const splitCount = isInvestment ? 1 : (syncSplitwise ? (swMode === 'group' ? groupSplitCount : friendSplitCount) : 1);

  const unequalTotal = useMemo(
    () => swSplitType === 'unequal'
      ? Object.values(swUnequalShares).reduce((s, v) => s + (parseFloat(v) || 0), 0)
      : 0,
    [swUnequalShares, swSplitType],
  );
  const unequalRemaining = numericAmount - unequalTotal;
  const unequalValid = Math.abs(unequalRemaining) < 0.01;

  const getMemberName = (id) => {
    const m = swGroupMembers.find((x) => x.id === id);
    return m ? (m.first_name || ('User ' + m.id)) : ('User ' + id);
  };
  const getFriendName = (friend) =>
    friend.first_name ? (friend.first_name + ' ' + (friend.last_name || '')).trim() : (friend.email || ('User ' + friend.id));

  const reset = () => {
    setDate(todayIso());
    setAmount('');
    setType('Grocery');
    setDescription('');
    setSplitTitle('');
    setSyncSplitwise(false);
    setSwMode('group');
    setSwGroupId('');
    setSwGroupMembers([]);
    setSwSelectedMembers([]);
    setSwSelectedFriends([]);
    setSwSplitType('equal');
    setSwUnequalShares({});
    setMyPaid('');
    setShowDatePicker(false);
  };

  const submit = async () => {
    if (!numericAmount || numericAmount <= 0) return;
    const payload = {
      date: isoDate,
      amount: numericAmount,
      type,
      split_count: splitCount,
      description: description.trim() || null,
      split_title: splitTitle.trim() || null,
    };
    if (syncSplitwise && splitwiseConnected) {
      payload.splitwise_sync = true;
      if (swMode === 'group' && swGroupId) {
        payload.splitwise_group_id = Number(swGroupId);
        payload.splitwise_split_equally = swSplitType === 'equal';
        payload.splitwise_member_ids = swSelectedMembers;
        if (swSplitType === 'unequal' && unequalValid) {
          payload.splitwise_shares = swUnequalShares;
        }
      } else if (swMode === 'friends' && swSelectedFriends.length > 0) {
        payload.splitwise_friend_ids = swSelectedFriends.map((f) => f.id);
        payload.splitwise_split_equally = swSplitType === 'equal';
        if (swSplitType === 'unequal' && unequalValid) {
          payload.splitwise_shares = swUnequalShares;
        }
      }
      if (myPaid) payload.splitwise_paid = parseFloat(myPaid) || numericAmount;
    }
    const success = await onSubmit(payload);
    if (success) { reset(); onClose(); }
  };

  const groupOptions = (splitwiseGroups || []).map((g) => ({ label: g.name, value: String(g.id) }));
  const unequalKeys = swSplitType === 'unequal' ? Object.keys(swUnequalShares) : [];

  // Themed styles (inline so colors are reactive)
  const t = {
    input: { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.textPrimary },
    chip: { borderColor: colors.border, backgroundColor: colors.card },
    chipActive: { borderColor: colors.accent, backgroundColor: colors.accentLight },
    chipText: { color: colors.textMuted },
    chipTextActive: { color: colors.accent },
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.bg, borderColor: colors.border }]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Add Expense</Text>
            <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.cardElevated }]} hitSlop={10}>
              <FontAwesomeFreeSolid name="xmark" size={14} color={colors.textMuted} />
            </Pressable>
          </View>

          {/* Custom calendar — nested Modal, renders on top of this slide-up Modal */}
          <CalendarModal
            visible={showDatePicker}
            value={date}
            onConfirm={(d) => { setDate(d); setShowDatePicker(false); }}
            onCancel={() => setShowDatePicker(false)}
            colors={colors}
          />

          <ScrollView contentContainerStyle={styles.form} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

            {/* ── Date ── */}
            <Text style={[styles.label, { color: colors.textMuted }]}>DATE</Text>
            <Pressable
              style={[styles.dateTrigger, { backgroundColor: colors.inputBg, borderColor: colors.accent }]}
              onPress={() => setShowDatePicker(true)}
            >
              <FontAwesomeFreeSolid name="calendar-days" size={14} color={colors.accent} />
              <Text style={[styles.dateValue, { color: colors.textPrimary }]}>{isoDate}</Text>
              <FontAwesomeFreeSolid name="chevron-right" size={12} color={colors.accent} />
            </Pressable>

            {/* ── Category ── */}
            <Text style={[styles.label, { color: colors.textMuted }]}>CATEGORY</Text>
            <View style={styles.typeWrap}>
              {EXPENSE_TYPES.map(({ label, value, icon }) => {
                const active = value === type;
                return (
                  <Pressable
                    key={value}
                    style={[styles.typeChip, active ? t.chipActive : t.chip]}
                    onPress={() => setType(value)}
                  >
                    <FontAwesomeFreeSolid name={icon} size={11} color={active ? colors.accent : colors.textMuted} />
                    <Text style={[styles.typeChipText, active ? t.chipTextActive : t.chipText]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* ── Amount ── */}
            <Text style={[styles.label, { color: colors.textMuted }]}>AMOUNT (Rs)</Text>
            <View style={[styles.inputRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
              <FontAwesomeFreeSolid name="indian-rupee-sign" size={14} color={colors.textMuted} />
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                style={[styles.inputFlex, { color: colors.textPrimary }]}
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            {/* ── Description ── */}
            <Text style={[styles.label, { color: colors.textMuted }]}>DESCRIPTION (OPTIONAL)</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              style={[styles.input, t.input]}
              placeholder="Weekly groceries…"
              placeholderTextColor={colors.textMuted}
            />

            {/* ── Splitwise — not connected ── */}
            {!splitwiseConnected && !isInvestment && splitwiseOauthEnabled ? (
              <View style={[styles.swCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.swCardHeader}>
                  <FontAwesomeFreeSolid name="link" size={14} color={colors.accent} />
                  <Text style={[styles.swCardTitle, { color: colors.textPrimary }]}>Splitwise</Text>
                </View>
                <Text style={[styles.hint, { color: colors.textMuted }]}>Connect once to sync expenses and splits.</Text>
                <Pressable style={[styles.accentOutlineBtn, { borderColor: colors.accent, backgroundColor: colors.accentLight }]} onPress={onRequireSplitwiseLogin}>
                  <Text style={[styles.accentOutlineBtnText, { color: colors.accent }]}>Login with Splitwise →</Text>
                </Pressable>
              </View>
            ) : null}

            {/* ── Splitwise — connected ── */}
            {splitwiseConnected && !isInvestment ? (
              <View style={[styles.swCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.switchRow}>
                  <View style={styles.swCardHeader}>
                    <FontAwesomeFreeSolid name="link" size={14} color={syncSplitwise ? colors.accent : colors.textMuted} />
                    <Text style={[styles.swCardTitle, { color: colors.textPrimary }]}>Sync to Splitwise</Text>
                  </View>
                  <Switch
                    value={syncSplitwise}
                    onValueChange={setSyncSplitwise}
                    trackColor={{ false: colors.border, true: colors.accent }}
                    thumbColor={syncSplitwise ? '#fff' : colors.textMuted}
                  />
                </View>

                {syncSplitwise ? (
                  <>
                    <Text style={[styles.label, { color: colors.textMuted, marginTop: 4 }]}>SPLIT TITLE (OPTIONAL)</Text>
                    <TextInput
                      value={splitTitle}
                      onChangeText={setSplitTitle}
                      style={[styles.input, t.input]}
                      placeholder="Dinner with friends"
                      placeholderTextColor={colors.textMuted}
                    />

                    <Text style={[styles.label, { color: colors.textMuted }]}>SPLIT WITH</Text>
                    <View style={[styles.modeToggle, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}>
                      {[{ k: 'group', l: 'Group', i: 'people-group' }, { k: 'friends', l: 'Friends', i: 'user-group' }].map(({ k, l, i }) => (
                        <Pressable key={k} style={[styles.modeBtn, swMode === k && { backgroundColor: colors.accent }]} onPress={() => setSwMode(k)}>
                          <FontAwesomeFreeSolid name={i} size={12} color={swMode === k ? '#fff' : colors.textMuted} />
                          <Text style={[styles.modeBtnText, { color: swMode === k ? '#fff' : colors.textMuted }]}>{l}</Text>
                        </Pressable>
                      ))}
                    </View>

                    {swMode === 'group' ? (
                      <>
                        <Text style={[styles.label, { color: colors.textMuted }]}>GROUP</Text>
                        {groupOptions.length === 0 ? (
                          <Text style={[styles.hint, { color: colors.textMuted }]}>No groups found.</Text>
                        ) : (
                          <DropdownSelect
                            label="Select Splitwise Group"
                            value={swGroupId}
                            options={groupOptions}
                            onSelect={setSwGroupId}
                            placeholder="Pick a group…"
                            colors={colors}
                          />
                        )}
                        {swGroupId && swGroupMembers.length > 0 ? (
                          <>
                            <Text style={[styles.label, { color: colors.textMuted }]}>MEMBERS TO INCLUDE</Text>
                            <View style={styles.chipWrap}>
                              {swGroupMembers.map((m) => {
                                const on = swSelectedMembers.includes(m.id);
                                return (
                                  <Pressable key={m.id} style={[styles.memberChip, on ? t.chipActive : t.chip]} onPress={() => toggleMember(m.id)}>
                                    <FontAwesomeFreeSolid name={on ? 'check' : 'user'} size={10} color={on ? colors.accent : colors.textMuted} />
                                    <Text style={[styles.memberChipText, on ? t.chipTextActive : t.chipText]}>
                                      {m.first_name || ('User ' + m.id)}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          </>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <Text style={[styles.label, { color: colors.textMuted }]}>FRIENDS TO SPLIT WITH</Text>
                        {(splitwiseFriends || []).length === 0 ? (
                          <Text style={[styles.hint, { color: colors.textMuted }]}>No friends found.</Text>
                        ) : (
                          <View style={styles.chipWrap}>
                            {(splitwiseFriends || []).map((f) => {
                              const on = swSelectedFriends.find((x) => x.id === f.id);
                              return (
                                <Pressable key={f.id} style={[styles.memberChip, on ? t.chipActive : t.chip]} onPress={() => toggleFriend(f)}>
                                  <FontAwesomeFreeSolid name={on ? 'check' : 'user'} size={10} color={on ? colors.accent : colors.textMuted} />
                                  <Text style={[styles.memberChipText, on ? t.chipTextActive : t.chipText]}>
                                    {getFriendName(f)}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        )}
                      </>
                    )}

                    <Text style={[styles.label, { color: colors.textMuted }]}>HOW TO SPLIT</Text>
                    <View style={[styles.modeToggle, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}>
                      {[{ k: 'equal', l: 'Equal', i: 'scale-balanced' }, { k: 'unequal', l: 'Unequal', i: 'sliders' }].map(({ k, l, i }) => (
                        <Pressable key={k} style={[styles.modeBtn, swSplitType === k && { backgroundColor: colors.accent }]} onPress={() => handleSplitTypeChange(k)}>
                          <FontAwesomeFreeSolid name={i} size={12} color={swSplitType === k ? '#fff' : colors.textMuted} />
                          <Text style={[styles.modeBtnText, { color: swSplitType === k ? '#fff' : colors.textMuted }]}>{l}</Text>
                        </Pressable>
                      ))}
                    </View>

                    {swSplitType === 'equal' && numericAmount > 0 ? (
                      <View style={[styles.splitSummary, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
                        <FontAwesomeFreeSolid name="scale-balanced" size={12} color={colors.accent} />
                        <Text style={[styles.splitSummaryText, { color: colors.accent }]}>
                          {'Rs ' + (numericAmount / splitCount).toFixed(2) + ' each × ' + splitCount + ' people'}
                        </Text>
                      </View>
                    ) : null}

                    {swSplitType === 'unequal' ? (
                      <View style={styles.unequalContainer}>
                        <View style={styles.unequalRow}>
                          <FontAwesomeFreeSolid name="circle-user" size={14} color={colors.accent} />
                          <Text style={[styles.unequalName, { color: colors.textPrimary }]}>Me</Text>
                          <TextInput
                            style={[styles.unequalInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.textPrimary }]}
                            keyboardType="decimal-pad"
                            value={swUnequalShares['me'] || ''}
                            onChangeText={(v) => setSwUnequalShares((prev) => ({ ...prev, me: v }))}
                            placeholder="0.00"
                            placeholderTextColor={colors.textMuted}
                          />
                        </View>
                        {unequalKeys.filter((k) => k !== 'me').map((k) => {
                          const displayName = swMode === 'group'
                            ? getMemberName(parseInt(k))
                            : (() => { const f = swSelectedFriends.find((x) => String(x.id) === k); return f ? getFriendName(f) : ('User ' + k); })();
                          return (
                            <View key={k} style={styles.unequalRow}>
                              <FontAwesomeFreeSolid name="user" size={14} color={colors.textMuted} />
                              <Text style={[styles.unequalName, { color: colors.textPrimary }]}>{displayName}</Text>
                              <TextInput
                                style={[styles.unequalInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.textPrimary }]}
                                keyboardType="decimal-pad"
                                value={swUnequalShares[k] || ''}
                                onChangeText={(v) => setSwUnequalShares((prev) => ({ ...prev, [k]: v }))}
                                placeholder="0.00"
                                placeholderTextColor={colors.textMuted}
                              />
                            </View>
                          );
                        })}
                        <View style={[styles.unequalTotal, { borderColor: unequalValid ? colors.success : colors.danger, backgroundColor: unequalValid ? colors.success + '15' : colors.danger + '15' }]}>
                          <Text style={[styles.unequalTotalLabel, { color: colors.textMuted }]}>Allocated:</Text>
                          <Text style={[styles.unequalTotalValue, { color: unequalValid ? colors.success : colors.danger }]}>
                            {'Rs ' + unequalTotal.toFixed(2) + ' / Rs ' + numericAmount.toFixed(2)}
                            {!unequalValid ? (' (' + (unequalRemaining > 0 ? '+' : '') + unequalRemaining.toFixed(2) + ')') : ''}
                          </Text>
                        </View>
                      </View>
                    ) : null}

                    <Text style={[styles.label, { color: colors.textMuted }]}>AMOUNT PAID BY ME (OPTIONAL)</Text>
                    <View style={[styles.inputRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                      <FontAwesomeFreeSolid name="indian-rupee-sign" size={14} color={colors.textMuted} />
                      <TextInput
                        value={myPaid}
                        onChangeText={setMyPaid}
                        keyboardType="decimal-pad"
                        style={[styles.inputFlex, { color: colors.textPrimary }]}
                        placeholder={numericAmount.toFixed(2) + ' (full by default)'}
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}

            <Pressable
              style={[
                styles.submitBtn,
                { backgroundColor: colors.accent },
                (!numericAmount || (syncSplitwise && swSplitType === 'unequal' && !unequalValid && numericAmount > 0)) && styles.submitBtnDisabled,
              ]}
              onPress={submit}
            >
              <FontAwesomeFreeSolid name="floppy-disk" size={16} color="#fff" />
              <Text style={styles.submitText}>Save Expense</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const dd = StyleSheet.create({
  trigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  valueText: { fontSize: 14, flex: 1 },
  placeholder: { fontSize: 14, flex: 1 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  sheet: { borderRadius: 18, width: '100%', maxWidth: 360, padding: 16, borderWidth: 1 },
  sheetTitle: { fontWeight: '800', fontSize: 15, marginBottom: 12 },
  option: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 8, marginBottom: 4 },
  optionText: { fontSize: 14 },
});

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '95%', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, paddingTop: 8 },
  handle: { width: 40, height: 4, borderRadius: 99, alignSelf: 'center', marginBottom: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 20, fontWeight: '900' },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  form: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40, gap: 10 },
  label: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, gap: 8 },
  inputFlex: { flex: 1, paddingVertical: 12, fontSize: 14 },
  dateTrigger: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  dateValue: { flex: 1, fontSize: 15, fontWeight: '700' },
  typeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  typeChipText: { fontSize: 12 },
  swCard: { marginTop: 4, borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  swCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swCardTitle: { fontWeight: '800', fontSize: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hint: { fontSize: 12 },
  accentOutlineBtn: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  accentOutlineBtnText: { fontWeight: '800', fontSize: 14 },
  modeToggle: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  modeBtnText: { fontWeight: '700', fontSize: 13 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  memberChipText: { fontSize: 12 },
  splitSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12, borderWidth: 1 },
  splitSummaryText: { fontWeight: '700', fontSize: 13 },
  unequalContainer: { gap: 8 },
  unequalRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unequalName: { flex: 1, fontSize: 13 },
  unequalInput: { width: 110, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, textAlign: 'right', fontSize: 14 },
  unequalTotal: { borderRadius: 12, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1 },
  unequalTotalLabel: { fontSize: 12, fontWeight: '700' },
  unequalTotalValue: { fontSize: 12, fontWeight: '700' },
  submitBtn: { marginTop: 12, borderRadius: 12, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: { color: '#fff', fontWeight: '900', fontSize: 16, letterSpacing: 0.5 },
});
