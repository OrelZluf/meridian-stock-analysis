'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, type ClientUser } from '@/lib/api';

interface AuthContextValue {
  user: ClientUser | null;
  isManager: boolean;
  googleConfigured: boolean;
  authLoading: boolean;
  refreshAuth: () => Promise<void>;
  demoLogin: (email: string, name?: string) => Promise<ClientUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.getMe();
      setUser(res.user);
      setGoogleConfigured(res.googleConfigured);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const demoLogin = useCallback(async (email: string, name?: string) => {
    const res = await api.demoLogin(email, name);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isManager: user?.role === 'manager',
      googleConfigured,
      authLoading,
      refreshAuth,
      demoLogin,
      logout,
    }),
    [user, googleConfigured, authLoading, refreshAuth, demoLogin, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
