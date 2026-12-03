import type { AuthResponse, LoginInput, RegisterInput, UserDTO } from '@modanet/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, getRefreshToken, initApi, onSessionChange, request, saveSession } from '../../lib/api';

type Status = 'loading' | 'anonymous' | 'authenticated' | 'offline';

interface AuthValue {
  status: Status;
  user: UserDTO | null;
  login(input: LoginInput): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  setUser(user: UserDTO): void;
  retry(): void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<UserDTO | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { hasSession } = await initApi();
      if (!hasSession) return !cancelled && setStatus('anonymous');
      try {
        const me = await request<UserDTO>('/api/me');
        if (cancelled) return;
        setUser(me);
        setStatus('authenticated');
      } catch (err) {
        if (cancelled) return;
        setStatus(err instanceof ApiError && err.status === 0 ? 'offline' : 'anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(
    () =>
      onSessionChange((loggedIn) => {
        if (!loggedIn) {
          setUser(null);
          setStatus('anonymous');
          queryClient.clear();
        }
      }),
    [queryClient],
  );

  const accept = useCallback(async (auth: AuthResponse) => {
    await saveSession(auth);
    setUser(auth.user);
    setStatus('authenticated');
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      setUser,
      retry: () => setAttempt((a) => a + 1),
      login: async (input) => accept(await request<AuthResponse>('/api/auth/login', { method: 'POST', body: input, auth: false })),
      register: async (input) =>
        accept(await request<AuthResponse>('/api/auth/register', { method: 'POST', body: input, auth: false })),
      logout: async () => {
        const refreshToken = getRefreshToken();
        if (refreshToken) {
          await request('/api/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(() => {});
        }
        await saveSession(null);
      },
    }),
    [status, user, accept],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
