import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import {
  HttpPosApi,
  JsonStoreRepository,
  PosEngine,
  type PosApi,
  type Session,
} from '@mockpos/core';
import { ENV } from '../config/env';
import { useCart } from '../state/cart';
import { useOutbox } from './outbox';

export type Mode = 'local' | 'remote';
export interface Connection {
  mode: Mode;
  url: string;
}

const CONNECTION_KEY = 'mockpos:connection';

let localEngine: Promise<PosEngine> | null = null;

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

async function openLocalEngine(): Promise<PosEngine> {
  const engine = new PosEngine({
    repo: new JsonStoreRepository(AsyncStorage, 'mockpos:local'),
    defaultTimezone: deviceTimezone(),
  });
  await engine.seedIfEmpty({ timezone: deviceTimezone() });
  return engine;
}

/** One engine per app run; a failed start is forgotten so the next call tries again. */
function getLocalEngine(): Promise<PosEngine> {
  localEngine ??= openLocalEngine().catch((err: unknown) => {
    localEngine = null;
    throw err;
  });
  return localEngine;
}

/** When the web build is served by the MockPOS server, talk to the same origin automatically. */
async function probeSameOrigin(): Promise<string | null> {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    !window.location?.origin?.startsWith('http')
  )
    return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${window.location.origin}/api/v1/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    const body = (await res.json()) as { success?: boolean };
    return body.success ? window.location.origin : null;
  } catch {
    return null;
  }
}

async function resolveConnection(): Promise<Connection> {
  const stored = await AsyncStorage.getItem(CONNECTION_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Connection;
      if (parsed.mode === 'local' || (parsed.mode === 'remote' && parsed.url)) return parsed;
    } catch {
      // Fall through to defaults when storage is corrupt.
    }
  }
  if (ENV.apiUrl) return { mode: 'remote', url: ENV.apiUrl };
  const origin = await probeSameOrigin();
  return origin ? { mode: 'remote', url: origin } : { mode: 'local', url: '' };
}

interface PosContextValue {
  ready: boolean;
  connection: Connection;
  api: PosApi;
  session: Session | null;
  login(pin: string): Promise<void>;
  logout(): Promise<void>;
  setConnection(next: Connection): Promise<void>;
  /** Local mode only: wipes data and restores the demo cafe. */
  resetDemo(): Promise<void>;
}

const Ctx = createContext<PosContextValue | null>(null);

// Placeholder used before the real API is ready; every call fails loudly rather than silently.
const notReady = new HttpPosApi({ baseUrl: 'http://invalid.local' });

export function PosProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [connection, setConn] = useState<Connection>({ mode: 'local', url: '' });
  const [api, setApi] = useState<PosApi>(notReady);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const generation = useRef(0);

  const build = useCallback(async (conn: Connection): Promise<PosApi> => {
    if (conn.mode === 'local') return getLocalEngine();
    return new HttpPosApi({ baseUrl: conn.url, onUnauthorized: () => setSession(null) });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const conn = await resolveConnection();
      const next = await build(conn);
      if (cancelled) return;
      setConn(conn);
      setApi(next);
      setReady(true);
    })().catch(() => setReady(true));
    return () => {
      cancelled = true;
    };
  }, [build]);

  const login = useCallback(
    async (pin: string) => {
      setSession(await api.login(pin));
    },
    [api],
  );

  const logout = useCallback(async () => {
    await api.logout();
    setSession(null);
    queryClient.clear();
  }, [api, queryClient]);

  const setConnection = useCallback(
    async (next: Connection) => {
      const id = ++generation.current;
      // Everything that can fail comes before signing out, so a failed save changes nothing.
      const nextApi = await build(next);
      if (id !== generation.current) return;
      if (next.mode !== connection.mode || next.url !== connection.url) {
        // Queued changes belong to the old server, so they must be gone before the new one is
        // stored, in case the app is closed in between. They come back if storing it fails.
        const waiting = useOutbox.getState().ops;
        await useOutbox.getState().clear();
        try {
          await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify(next));
        } catch (err) {
          for (const op of waiting) await useOutbox.getState().enqueue(op);
          throw err;
        }
        useCart.getState().clear();
      } else {
        await AsyncStorage.setItem(CONNECTION_KEY, JSON.stringify(next));
      }
      if (id !== generation.current) return;
      await api.logout();
      queryClient.clear();
      setSession(null);
      setConn(next);
      setApi(nextApi);
    },
    [api, build, connection, queryClient],
  );

  const resetDemo = useCallback(async () => {
    if (connection.mode !== 'local') return;
    const engine = await getLocalEngine();
    try {
      await engine.resetDemoData({ timezone: deviceTimezone() });
      setSession(null);
    } finally {
      // The old orders and menu are gone even when restoring the sample data fails.
      useCart.getState().clear();
      queryClient.clear();
    }
  }, [connection.mode, queryClient]);

  const value = useMemo(
    () => ({ ready, connection, api, session, login, logout, setConnection, resetDemo }),
    [ready, connection, api, session, login, logout, setConnection, resetDemo],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePos(): PosContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePos must be used inside PosProvider');
  return ctx;
}
