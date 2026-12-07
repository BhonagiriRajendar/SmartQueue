import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('sq_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  // Synchronize authentication status on mount
  useEffect(() => {
    let isMounted = true;

    async function checkAuth() {
      const token = localStorage.getItem('sq_access_token');
      if (!token) {
        localStorage.removeItem('sq_user');
        if (isMounted) {
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        const res = await authAPI.getMe();
        if (isMounted && res.data?.data) {
          const userData = res.data.data;
          setUser(userData);
          localStorage.setItem('sq_user', JSON.stringify(userData));
        }
      } catch {
        // If getMe fails, api.js interceptor will attempt refresh or logout
        if (isMounted) {
          const stored = localStorage.getItem('sq_user');
          if (!stored) setUser(null);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    checkAuth();

    // Listen for custom logout event emitted by api interceptor
    const handleForceLogout = () => {
      setUser(null);
    };
    window.addEventListener('auth:logout', handleForceLogout);

    return () => {
      isMounted = false;
      window.removeEventListener('auth:logout', handleForceLogout);
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const response = await authAPI.login({ email, password });
    const { token, accessToken, refreshToken, user: loggedUser } = response.data?.data || {};

    const authToken = accessToken || token;
    if (authToken) {
      localStorage.setItem('sq_access_token', authToken);
    }
    if (refreshToken) {
      localStorage.setItem('sq_refresh_token', refreshToken);
    }
    if (loggedUser) {
      localStorage.setItem('sq_user', JSON.stringify(loggedUser));
      setUser(loggedUser);
    }

    return loggedUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authAPI.logout();
    } catch {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem('sq_access_token');
      localStorage.removeItem('sq_refresh_token');
      localStorage.removeItem('sq_user');
      setUser(null);
    }
  }, []);

  const value = {
    user,
    setUser,
    loading,
    isAuthenticated: Boolean(user && localStorage.getItem('sq_access_token')),
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
