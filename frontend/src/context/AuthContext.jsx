import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data);
    } catch {
      setUser(null);
      localStorage.removeItem('klu_access_token');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email, password, expectedRole = null) => {
    const { data } = await api.post('/auth/login', {
      email,
      password,
      expected_role: expectedRole,
    });
    if (data.access_token) {
      localStorage.setItem('klu_access_token', data.access_token);
    }
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore if token already expired
    }
    localStorage.removeItem('klu_access_token');
    setUser(null);
  }, []);

  const hasPermission = useCallback(
    (perm) => {
      if (!user || user.role !== 'admin') return false;
      if (user.is_super_admin) return true;
      return Array.isArray(user.admin_permissions) && user.admin_permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, logout, refreshUser, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

