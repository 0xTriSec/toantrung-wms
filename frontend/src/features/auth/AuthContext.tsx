import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, setAccessToken } from '../../services/api';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: string;
  partnerId: string | null;
  permissions: string[];
  mustChangePassword: boolean;
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<AuthUser | null>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.post('/auth/login', { username, password });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    return res.data.user as AuthUser;
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout'); } catch { /* bỏ qua */ }
    setAccessToken(null);
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.post('/auth/refresh');
      setAccessToken(r.data.accessToken);
      const me = await api.get('/auth/me');
      setUser(me.data.user);
      return me.data.user as AuthUser;
    } catch {
      setAccessToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
      setInitialized(true);
    }
  }, []);

  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    void refreshMe();
  }, [refreshMe]);

  const value = useMemo(() => ({ user, loading, login, logout, refreshMe }), [user, loading, login, logout, refreshMe]);
  if (!initialized) {
    return (
      <Ctx.Provider value={value}>
        <div style={{ padding: 48, textAlign: 'center' }}>Đang tải...</div>
      </Ctx.Provider>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth phải dùng trong AuthProvider');
  return v;
}

export function usePermission(code: string): boolean {
  const { user } = useAuth();
  return !!user?.permissions.includes(code);
}
