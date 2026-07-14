import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function LoginScreen() {
  const { login, register } = useAuth();
  const { colors } = useTheme();
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (!username.trim() || !password) return;
    try {
      setLoading(true);
      if (mode === 'login') await login(username, password);
      else await register(username, password);
    } catch (error) {
      const message = error?.response?.data?.detail || 'Could not reach server';
      Alert.alert('Authentication failed', String(message));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: colors.bg }]} behavior={Platform.select({ ios: 'padding', android: undefined })}>
      <View style={styles.logoSection}>
        <FontAwesomeFreeSolid name="money-bill-trend-up" size={56} color={colors.accent} />
        <Text style={[styles.logo, { color: colors.textPrimary }]}>ExpenseReport</Text>
        <Text style={[styles.subtitle, { color: colors.accent }]}>Track · Split · Export</Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.switchRow, { backgroundColor: colors.bg, borderColor: colors.border }]}>
          <Pressable onPress={() => setMode('login')} style={[styles.switchBtn, mode === 'login' && { backgroundColor: colors.accent }]}>
            <FontAwesomeFreeSolid name="right-to-bracket" size={13} color={mode === 'login' ? '#fff' : colors.textMuted} />
            <Text style={[styles.switchText, { color: mode === 'login' ? '#fff' : colors.textMuted }]}>Sign In</Text>
          </Pressable>
          <Pressable onPress={() => setMode('register')} style={[styles.switchBtn, mode === 'register' && { backgroundColor: colors.accent }]}>
            <FontAwesomeFreeSolid name="user-plus" size={13} color={mode === 'register' ? '#fff' : colors.textMuted} />
            <Text style={[styles.switchText, { color: mode === 'register' ? '#fff' : colors.textMuted }]}>Register</Text>
          </Pressable>
        </View>

        <View style={[styles.inputWrapper, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
          <FontAwesomeFreeSolid name="user" size={15} color={colors.textMuted} />
          <TextInput
            style={[styles.input, { color: colors.textPrimary }]}
            value={username}
            onChangeText={setUsername}
            placeholder="Username"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
          />
        </View>

        <View style={[styles.inputWrapper, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
          <FontAwesomeFreeSolid name="lock" size={15} color={colors.textMuted} />
          <TextInput
            style={[styles.input, { color: colors.textPrimary }]}
            value={password}
            onChangeText={setPassword}
            placeholder={mode === 'register' ? 'Password (min 6 chars)' : 'Password'}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
          />
        </View>

        <Pressable style={[styles.submitBtn, { backgroundColor: colors.accent }, loading && styles.submitBtnDisabled]} onPress={onSubmit} disabled={loading}>
          <FontAwesomeFreeSolid name={loading ? 'spinner' : mode === 'login' ? 'right-to-bracket' : 'user-plus'} size={15} color="#fff" />
          <Text style={styles.submitText}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20 },
  logoSection: { alignItems: 'center', marginBottom: 32, gap: 8 },
  logo: { fontSize: 28, fontWeight: '900', letterSpacing: 1 },
  subtitle: { fontSize: 14, fontWeight: '600' },
  card: { borderRadius: 20, padding: 24, borderWidth: 1, gap: 14 },
  switchRow: { flexDirection: 'row', borderRadius: 12, overflow: 'hidden', borderWidth: 1 },
  switchBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  switchText: { fontWeight: '700', fontSize: 13 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, gap: 10 },
  input: { flex: 1, paddingVertical: 12, fontSize: 14 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 14 },
  submitBtnDisabled: { opacity: 0.6 },
  submitText: { color: '#fff', fontWeight: '900', fontSize: 15 },
});
