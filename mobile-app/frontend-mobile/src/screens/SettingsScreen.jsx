import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';
import { splitwiseAuthorizeUrl, splitwiseDisconnect, splitwiseOAuthConfig, splitwiseSetOwnUser, splitwiseStatus } from '../api/splitwise';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

function parseQuery(url) {
  try {
    const parsed = Linking.parse(url);
    return parsed.queryParams || {};
  } catch { return {}; }
}

function InfoRow({ icon, label, value, colors }) {
  return (
    <View style={styles.infoRow}>
      <FontAwesomeFreeSolid name={icon} size={14} color={colors.textMuted} style={{ width: 20 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{label}</Text>
        <Text style={[styles.infoValue, { color: colors.textPrimary }]}>{value}</Text>
      </View>
    </View>
  );
}

function SectionCard({ children, colors }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {children}
    </View>
  );
}

function CardHeader({ icon, title, badge, colors }) {
  return (
    <View style={styles.cardHeader}>
      <FontAwesomeFreeSolid name={icon} size={16} color={colors.accent} />
      <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{title}</Text>
      {badge}
    </View>
  );
}

export default function SettingsScreen() {
  const { auth, logout } = useAuth();
  const { isDark, toggleTheme, colors } = useTheme();
  const [oauthEnabled, setOauthEnabled] = useState(false);
  const [swStat, setSwStat] = useState(null);

  const load = useCallback(async () => {
    if (!auth?.token) return;
    try {
      const [oauth, status] = await Promise.all([splitwiseOAuthConfig(), splitwiseStatus(auth.token)]);
      setOauthEnabled(Boolean(oauth.oauth_enabled));
      setSwStat(status);
    } catch {
      setOauthEnabled(false);
      setSwStat({ connected: false });
    }
  }, [auth?.token]);

  useEffect(() => { load(); }, [load]);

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

  const startSplitwiseAuth = async () => {
    try {
      const data = await splitwiseAuthorizeUrl(auth.token);
      await Linking.openURL(data.url);
    } catch (error) {
      Alert.alert('Splitwise', String(error?.response?.data?.detail || 'Unable to start OAuth flow'));
    }
  };

  const disconnectSplitwise = async () => {
    Alert.alert('Disconnect Splitwise', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: async () => {
        try { await splitwiseDisconnect(auth.token); await load(); }
        catch (error) { Alert.alert('Splitwise', String(error?.response?.data?.detail || 'Disconnect failed')); }
      }},
    ]);
  };

  const setOwnIdentity = async () => {
    if (!swStat?.splitwise_user?.id) return;
    try { await splitwiseSetOwnUser(auth.token, swStat.splitwise_user.id); await load(); }
    catch { Alert.alert('Splitwise', 'Could not update identity.'); }
  };

  const connectedBadge = (
    <View style={[styles.connectedBadge, { backgroundColor: colors.success + '22', borderColor: colors.success }]}>
      <Text style={[styles.connectedText, { color: colors.success }]}>Connected</Text>
    </View>
  );

  return (
    <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>

      {/* Account */}
      <SectionCard colors={colors}>
        <CardHeader icon="circle-user" title="Account" colors={colors} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <InfoRow icon="user" label="Signed in as" value={auth?.username || '—'} colors={colors} />
        <Pressable style={[styles.dangerBtn, { backgroundColor: colors.danger + '18', borderColor: colors.danger }]} onPress={logout}>
          <FontAwesomeFreeSolid name="right-from-bracket" size={14} color={colors.danger} />
          <Text style={[styles.dangerText, { color: colors.danger }]}>Sign Out</Text>
        </Pressable>
      </SectionCard>

      {/* Appearance */}
      <SectionCard colors={colors}>
        <CardHeader icon="palette" title="Appearance" colors={colors} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <View style={styles.switchRow}>
          <View style={styles.switchLabelRow}>
            <FontAwesomeFreeSolid name={isDark ? 'moon' : 'sun'} size={16} color={colors.accent} />
            <Text style={[styles.switchLabel, { color: colors.textPrimary }]}>{isDark ? 'Dark Mode' : 'Light Mode'}</Text>
          </View>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor={isDark ? '#fff' : colors.textMuted}
          />
        </View>
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          {isDark ? 'Switch to light mode for a brighter look.' : 'Switch to dark mode for eye-friendly usage.'}
        </Text>
      </SectionCard>

      {/* Splitwise */}
      <SectionCard colors={colors}>
        <CardHeader
          icon="link"
          title="Splitwise"
          badge={swStat?.connected ? connectedBadge : null}
          colors={colors}
        />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {!oauthEnabled ? (
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            OAuth not configured on backend. Set SPLITWISE credentials in backend env.
          </Text>
        ) : swStat?.connected ? (
          <>
            <InfoRow
              icon="user-check"
              label="Connected account"
              value={((swStat.splitwise_user?.first_name || '') + ' ' + (swStat.splitwise_user?.last_name || '')).trim() || '—'}
              colors={colors}
            />
            {swStat.splitwise_user?.email ? (
              <InfoRow icon="envelope" label="Email" value={swStat.splitwise_user.email} colors={colors} />
            ) : null}
            <Pressable
              style={[styles.outlineBtn, { borderColor: colors.accent }]}
              onPress={setOwnIdentity}
            >
              <FontAwesomeFreeSolid name="check-circle" size={14} color={colors.accent} />
              <Text style={[styles.outlineBtnText, { color: colors.accent }]}>Set "You pay as" to connected account</Text>
            </Pressable>
            <Pressable
              style={[styles.dangerBtn, { backgroundColor: colors.danger + '18', borderColor: colors.danger }]}
              onPress={disconnectSplitwise}
            >
              <FontAwesomeFreeSolid name="plug-circle-xmark" size={14} color={colors.danger} />
              <Text style={[styles.dangerText, { color: colors.danger }]}>Disconnect Splitwise</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.hint, { color: colors.textMuted }]}>Connect Splitwise to sync expense splits automatically.</Text>
            <Pressable style={[styles.accentBtn, { backgroundColor: colors.accent }]} onPress={startSplitwiseAuth}>
              <FontAwesomeFreeSolid name="link" size={14} color="#fff" />
              <Text style={styles.accentBtnText}>Login with Splitwise</Text>
            </Pressable>
          </>
        )}
      </SectionCard>

      {/* App info */}
      <SectionCard colors={colors}>
        <CardHeader icon="circle-info" title="App Info" colors={colors} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <InfoRow icon="mobile-screen" label="Version" value="1.0.0" colors={colors} />
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          Before publishing: set bundle ID, EAS project ID, app icons, privacy policy URL, and production API endpoint.
        </Text>
      </SectionCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 80 },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontWeight: '900', fontSize: 15, flex: 1 },
  divider: { height: 1, marginVertical: 4 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoLabel: { fontSize: 11 },
  infoValue: { fontWeight: '700', fontSize: 13 },
  hint: { fontSize: 12, lineHeight: 18 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchLabel: { fontWeight: '700', fontSize: 14 },
  accentBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 12 },
  accentBtnText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 10 },
  outlineBtnText: { fontWeight: '700', fontSize: 13 },
  dangerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 10 },
  dangerText: { fontWeight: '700', fontSize: 13 },
  connectedBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1 },
  connectedText: { fontWeight: '700', fontSize: 11 },
});
