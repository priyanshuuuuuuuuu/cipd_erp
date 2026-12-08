'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Pick the expected role from the current URL so admin tabs restore admin sessions
    // and student tabs restore student sessions, even if both tokens exist in storage.
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    let expectedRole = 'student';
    if (path.startsWith('/admin')) expectedRole = 'admin';
    else if (path.startsWith('/faculty')) expectedRole = 'faculty';

    // Try the URL-expected role first, then fall through to others, then legacy key
    const roleOrder = [
      expectedRole,
      ...['student', 'admin', 'faculty'].filter(r => r !== expectedRole),
    ];

    let restored = false;
    for (const role of roleOrder) {
      const savedToken = localStorage.getItem(`${role}_token`);
      const savedUser  = localStorage.getItem(`${role}_user`);
      if (savedToken && savedUser) {
        try {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
          restored = true;
        } catch {
          localStorage.removeItem(`${role}_token`);
          localStorage.removeItem(`${role}_user`);
        }
        break;
      }
    }

    // Legacy fallback — plain 'token' / 'user' keys
    if (!restored) {
      const savedToken = localStorage.getItem('token');
      const savedUser  = localStorage.getItem('user');
      if (savedToken && savedUser) {
        try {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
        } catch {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        }
      }
    }

    setLoading(false);
  }, []);

  // The saved user is a snapshot from sign-in. Re-read name and email so edits made elsewhere
  // (e.g. an admin renaming a faculty member) show up without signing out.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const fresh = data?.user;
        if (cancelled || !fresh) return;
        setUser((prev) => {
          if (!prev || prev.role !== fresh.role) return prev;
          if (prev.firstName === fresh.first_name && prev.lastName === fresh.last_name && prev.email === fresh.email) return prev;
          const next = { ...prev, firstName: fresh.first_name, lastName: fresh.last_name, email: fresh.email };
          const key = localStorage.getItem(`${next.role}_token`) === token ? `${next.role}_user` : 'user';
          localStorage.setItem(key, JSON.stringify(next));
          return next;
        });
      })
      .catch(() => {}); // offline or server error: keep the saved copy
    return () => { cancelled = true; };
  }, [token]);

  const login = async (identifier, password) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Login failed');
    }

    localStorage.setItem(`${data.user.role}_token`, data.token);
    localStorage.setItem(`${data.user.role}_user`,  JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);

    return data.user;
  };

  const markPasswordChanged = () => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, mustChangePassword: false };
      localStorage.setItem(`${next.role}_user`, JSON.stringify(next));
      return next;
    });
  };

  const completeGoogleLogin = (data) => {
    if (!data?.token || !data?.user || data.user.role !== 'student') {
      throw new Error('Google sign-in did not return an eligible student account');
    }

    localStorage.setItem('student_token', data.token);
    localStorage.setItem('student_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };
  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      // Ignore logout API errors
    }
    // Clear all possible role-scoped keys
    ['student', 'admin', 'faculty'].forEach(role => {
      localStorage.removeItem(`${role}_token`);
      localStorage.removeItem(`${role}_user`);
    });
    // Also clear legacy keys
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, authReady: !loading, login, completeGoogleLogin, logout, markPasswordChanged }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
