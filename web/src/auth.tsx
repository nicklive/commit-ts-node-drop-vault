import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { notifications } from '@mantine/notifications';
import { api, getToken, setToken, setUnauthorizedHandler, type Player } from './api';

interface AuthState {
  player: Player | null;
  /** True while a stored token is being checked on startup. */
  restoring: boolean;
  login: (username: string, password: string) => Promise<Player>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [restoring, setRestoring] = useState(() => getToken() !== null);

  // Restore a session from a stored token (e.g. after returning from the pay page).
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    api
      .me()
      .then(({ player }) => !cancelled && setPlayer(player))
      .catch(() => undefined) // a rejected token is cleared by the API client
      .finally(() => !cancelled && setRestoring(false));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setPlayer(null);
      notifications.show({ color: 'yellow', message: 'Your session ended. Please log in again.' });
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api.login(username, password);
    setToken(result.token);
    setPlayer(result.player);
    return result.player;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Logging out locally is enough if the server call fails.
    }
    setToken(null);
    setPlayer(null);
  }, []);

  const value = useMemo(
    () => ({ player, restoring, login, logout }),
    [player, restoring, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
