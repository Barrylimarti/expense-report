import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_KEY = 'expense_app_theme_mode';

const sharedTheme = {
  spacing: { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 },
  radius: { sm: 8, md: 12, lg: 18, xl: 24 },
};

const darkColors = {
  bg: '#111111',
  card: '#1C1C1C',
  cardElevated: '#252525',
  textPrimary: '#FFFFFF',
  textMuted: '#9A9A9A',
  accent: '#FF6B00',
  accent2: '#FF8C38',
  accentLight: '#FF6B0022',
  success: '#22C55E',
  warning: '#F59E0B',
  danger: '#EF4444',
  border: '#2E2E2E',
  tabBar: '#181818',
  inputBg: '#222222',
};

const lightColors = {
  bg: '#F4F4F4',
  card: '#FFFFFF',
  cardElevated: '#F0F0F0',
  textPrimary: '#111111',
  textMuted: '#666666',
  accent: '#E05A00',
  accent2: '#FF7A20',
  accentLight: '#E05A0020',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  border: '#E0E0E0',
  tabBar: '#FFFFFF',
  inputBg: '#F8F8F8',
};

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  // 'dark' | 'light' | 'system'
  const [mode, setMode] = useState('dark');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((stored) => {
      if (stored === 'dark' || stored === 'light' || stored === 'system') {
        setMode(stored);
      }
      setLoaded(true);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);

  const setThemeMode = useCallback((newMode) => {
    setMode(newMode);
    AsyncStorage.setItem(THEME_KEY, newMode);
  }, []);

  const isDark = useMemo(() => {
    if (mode === 'system') return systemScheme === 'dark';
    return mode === 'dark';
  }, [mode, systemScheme]);

  const colors = isDark ? darkColors : lightColors;

  const value = useMemo(() => ({
    isDark,
    mode,
    colors,
    theme: { colors, ...sharedTheme },
    toggleTheme,
    setThemeMode,
  }), [isDark, mode, colors, toggleTheme, setThemeMode]);

  if (!loaded) return null;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
