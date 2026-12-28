import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, refreshSession, setAccessToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const expireSession = () => {
      if (active) setUser(null);
    };
    window.addEventListener('askpdf:session-expired', expireSession);
    refreshSession()
      .then(() => authApi.me())
      .then((response) => { if (active) setUser(response.data.user); })
      .catch(() => { setAccessToken(null); if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });

    return () => {
      active = false;
      window.removeEventListener('askpdf:session-expired', expireSession);
    };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    async login(credentials) {
      const nextUser = await authApi.login(credentials);
      setUser(nextUser);
      return nextUser;
    },
    async register(details) {
      return authApi.register(details);
    },
    async logout() {
      try { await authApi.logout(); } finally { setAccessToken(null); setUser(null); }
    },
    async changePassword(credentials) {
      await authApi.changePassword(credentials);
      setAccessToken(null);
      setUser(null);
    },
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
