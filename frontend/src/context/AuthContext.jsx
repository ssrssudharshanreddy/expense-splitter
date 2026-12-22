import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { setUnauthorizedHandler, TOKEN_STORAGE_KEY } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));
  const [suspendedMessage, setSuspendedMessage] = useState('');

  const clearAuth = useCallback((info) => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    if (info?.reason === 'suspended') {
      setSuspendedMessage(
        info.message || 'Your account has been suspended by an administrator.'
      );
    }
  }, []);

  const clearSuspendedMessage = useCallback(() => setSuspendedMessage(''), []);

  useEffect(() => {
    setUnauthorizedHandler(clearAuth);
    return () => setUnauthorizedHandler(null);
  }, [clearAuth]);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!storedToken) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        if (active) {
          setUser(res.data.data);
          setToken(storedToken);
        }
      } catch (err) {
        if (active) {
          const msg = String(err?.response?.data?.error || '');
          const suspended =
            err?.response?.status === 403 && msg.toLowerCase().includes('account is suspended');
          clearAuth(
            suspended
              ? {
                  reason: 'suspended',
                  message: 'Your account has been suspended by an administrator.',
                }
              : undefined
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [clearAuth]);

  const login = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { token: nextToken, user: nextUser } = res.data.data;
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setSuspendedMessage('');
    setToken(nextToken);
    setUser(nextUser);
    return nextUser;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await api.post('/auth/register', payload);
    return res.data.data;
  }, []);

  const logout = useCallback(() => {
    setSuspendedMessage('');
    clearAuth();
  }, [clearAuth]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        suspendedMessage,
        clearSuspendedMessage,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
