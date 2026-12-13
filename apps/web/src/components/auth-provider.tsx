'use client';

import type {
  AcceptInviteRequest,
  ChangePasswordRequest,
  LoginRequest,
  SessionUser,
} from '@rbm/contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  api,
  clearAccessToken,
  refreshAccessToken,
  SESSION_EXPIRED_EVENT,
  setAccessToken,
} from '@/lib/api-client';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  user: SessionUser | null;
  status: AuthStatus;
  login: (input: LoginRequest) => Promise<SessionUser>;
  verifyEmail: (token: string) => Promise<{ next: string; user: SessionUser }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<SessionUser>;
  changePassword: (input: ChangePasswordRequest) => Promise<void>;
  acceptInvite: (input: AcceptInviteRequest) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): ReactNode {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const loadSession = useCallback(async (): Promise<SessionUser> => {
    const session = await api.auth.session();
    setUser(session);
    setStatus('authenticated');
    return session;
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap(): Promise<void> {
      try {
        await refreshAccessToken();
        const session = await api.auth.session();

        if (active) {
          setUser(session);
          setStatus('authenticated');
        }
      } catch {
        if (active) {
          clearAccessToken();
          setUser(null);
          setStatus('unauthenticated');
        }
      }
    }

    void bootstrap();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleExpired(): void {
      clearAccessToken();
      setUser(null);
      setStatus('unauthenticated');
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);

    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    };
  }, []);

  const login = useCallback(
    async (input: LoginRequest): Promise<SessionUser> => {
      const data = await api.auth.login(input);
      setAccessToken(data.access_token);

      try {
        return await loadSession();
      } catch (error) {
        clearAccessToken();
        setUser(null);
        setStatus('unauthenticated');
        throw error;
      }
    },
    [loadSession],
  );

  const verifyEmail = useCallback(
    async (token: string): Promise<{ next: string; user: SessionUser }> => {
      const data = await api.auth.verifyEmail({ token });
      setAccessToken(data.access_token);

      try {
        const session = await loadSession();
        return { next: data.next, user: session };
      } catch (error) {
        clearAccessToken();
        setUser(null);
        setStatus('unauthenticated');
        throw error;
      }
    },
    [loadSession],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.auth.logout();
    } finally {
      clearAccessToken();
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<SessionUser> => loadSession(), [loadSession]);

  const changePassword = useCallback(async (input: ChangePasswordRequest): Promise<void> => {
    await api.auth.changePassword(input);
    clearAccessToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const acceptInvite = useCallback(async (input: AcceptInviteRequest): Promise<void> => {
    await api.auth.acceptInvite(input);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      verifyEmail,
      logout,
      refreshUser,
      changePassword,
      acceptInvite,
    }),
    [user, status, login, verifyEmail, logout, refreshUser, changePassword, acceptInvite],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (context === null) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
