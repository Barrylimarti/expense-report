import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { clearAuth, getCurrentUser, loadAuth, login as loginApi, logout as logoutApi, register as registerApi, saveAuth } from '../api/auth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const stored = await loadAuth();
        if (!stored) return;

        await getCurrentUser(stored.token);
        if (active) setAuth(stored);
      } catch {
        await clearAuth();
      } finally {
        if (active) setLoading(false);
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await loginApi(username.trim(), password);
    await saveAuth(data.token, data.username);
    setAuth({ token: data.token, username: data.username });
  }, []);

  const register = useCallback(async (username, password) => {
    const data = await registerApi(username.trim(), password);
    await saveAuth(data.token, data.username);
    setAuth({ token: data.token, username: data.username });
  }, []);

  const logout = useCallback(async () => {
    try {
      if (auth?.token) {
        await logoutApi(auth.token);
      }
    } catch {
      // Ignore network errors during logout.
    } finally {
      await clearAuth();
      setAuth(null);
    }
  }, [auth]);

  const value = useMemo(() => ({
    auth,
    loading,
    isAuthenticated: Boolean(auth?.token),
    login,
    register,
    logout,
  }), [auth, loading, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
