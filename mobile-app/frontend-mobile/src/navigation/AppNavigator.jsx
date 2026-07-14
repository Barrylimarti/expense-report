import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { FontAwesomeFreeSolid } from '@react-native-vector-icons/fontawesome-free-solid';

import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import LoginScreen from '../screens/LoginScreen';
import ExpensesScreen from '../screens/ExpensesScreen';
import DailySummaryScreen from '../screens/DailySummaryScreen';
import MonthlySummaryScreen from '../screens/MonthlySummaryScreen';
import SettingsScreen from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICON_NAMES = {
  Expenses: 'receipt',
  Daily: 'calendar-days',
  Monthly: 'chart-bar',
  Settings: 'gear',
};

function AppTabs() {
  const { colors, isDark } = useTheme();

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.bg,
      card: colors.tabBar,
      border: colors.border,
      text: colors.textPrimary,
      primary: colors.accent,
    },
  };

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.card, shadowColor: 'transparent', borderBottomWidth: 0 },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '900', fontSize: 17 },
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 62,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', marginTop: 2 },
        tabBarIcon: ({ focused, color, size }) => (
          <FontAwesomeFreeSolid
            name={TAB_ICON_NAMES[route.name] || 'circle'}
            size={size ?? 22}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Expenses" component={ExpensesScreen} options={{ title: 'Expenses', headerTitle: 'Expenses' }} />
      <Tab.Screen name="Daily" component={DailySummaryScreen} options={{ title: 'Daily', headerTitle: 'Daily Summary' }} />
      <Tab.Screen name="Monthly" component={MonthlySummaryScreen} options={{ title: 'Monthly', headerTitle: 'Monthly Summary' }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings', headerTitle: 'Settings' }} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { isAuthenticated, loading } = useAuth();
  const { colors, isDark } = useTheme();

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.bg,
      card: colors.card,
      border: colors.border,
      text: colors.textPrimary,
      primary: colors.accent,
    },
  };

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <Stack.Screen name="AppTabs" component={AppTabs} />
        ) : (
          <Stack.Screen name="Login" component={LoginScreen} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
