import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { Attempt } from './scenarios';

const KEY = 'mockpos.training';

interface Saved {
  active: { scenarioId: string; startedAt: string } | null;
  history: Attempt[];
}

interface TrainingState extends Saved {
  start: (scenarioId: string) => void;
  cancel: () => void;
  finish: (attempt: Attempt) => void;
  clear: () => void;
}

// zustand/middleware is avoided on purpose: its ESM build uses import.meta, which Metro's web
// bundle (a classic script) cannot run.
export const useTraining = create<TrainingState>()((set) => ({
  active: null,
  history: [],
  start: (scenarioId) => set({ active: { scenarioId, startedAt: new Date().toISOString() } }),
  cancel: () => set({ active: null }),
  finish: (attempt) =>
    set((s) => ({ active: null, history: [attempt, ...s.history].slice(0, 100) })),
  clear: () => set({ active: null, history: [] }),
}));

let hydrated = false;

/** Restores saved attempts once, then keeps storage in step with the store. */
export async function hydrateTraining(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Saved>;
      useTraining.setState({
        active: saved.active ?? null,
        history: Array.isArray(saved.history) ? saved.history : [],
      });
    }
  } catch {
    // Corrupt or unavailable storage: start with a clean slate.
  }
  useTraining.subscribe((s) => {
    const saved: Saved = { active: s.active, history: s.history };
    AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => undefined);
  });
}

export function bestByScenario(history: Attempt[]): Record<string, Attempt> {
  const best: Record<string, Attempt> = {};
  for (const a of history) {
    const current = best[a.scenarioId];
    if (!current || a.score > current.score) best[a.scenarioId] = a;
  }
  return best;
}
