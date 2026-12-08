import type { SessionView } from '@industryfour/core';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api/client.ts';

export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; session: SessionView };

interface SessionContextValue {
  state: SessionState;
  signedIn: (session: SessionView) => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    void api.getSession().then((result) => {
      if (!active) return;
      setState(
        result.ok ? { status: 'authenticated', session: result.data } : { status: 'anonymous' },
      );
    });
    return () => {
      active = false;
    };
  }, []);

  const signedIn = useCallback((session: SessionView) => {
    setState({ status: 'authenticated', session });
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setState({ status: 'anonymous' });
  }, []);

  return (
    <SessionContext.Provider value={{ state, signedIn, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession needs a SessionProvider');
  return context;
}
