import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { usePos } from '../services/pos';
import { useLink, useOutbox } from '../services/outbox';

/** Subscribes to server pushes, refreshes screens when data changes and syncs queued actions. */
export function useLiveUpdates() {
  const { api, session, connection } = usePos();
  const qc = useQueryClient();
  const setOnline = useLink((s) => s.setOnline);
  const load = useOutbox((s) => s.load);
  const flush = useOutbox((s) => s.flush);

  const server = connection.mode === 'local' ? 'local' : connection.url;

  useEffect(() => {
    void load(server);
  }, [load, server]);

  useEffect(() => {
    if (!session || !api.watchChanges) {
      setOnline(true);
      return;
    }
    const sync = () => {
      void flush(api).finally(() => qc.invalidateQueries());
    };
    const stop = api.watchChanges({ onStatus: setOnline, onChange: sync });
    // Queued taps retry even when no change event arrives.
    const retry = setInterval(() => void flush(api), 10_000);

    // Browsers know immediately when the network drops or returns; react without waiting for a timeout.
    const goOffline = () => setOnline(false);
    const comeBack = () => {
      api
        .getCurrentShift()
        .then(() => {
          setOnline(true);
          sync();
        })
        .catch(() => undefined);
    };
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) {
      window.addEventListener('offline', goOffline);
      window.addEventListener('online', comeBack);
    }
    return () => {
      stop();
      clearInterval(retry);
      if (web) {
        window.removeEventListener('offline', goOffline);
        window.removeEventListener('online', comeBack);
      }
    };
  }, [api, session, qc, flush, setOnline]);
}
