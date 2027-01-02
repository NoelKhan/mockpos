import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { isPosError, newId, type Fulfillment, type PosApi } from '@mockpos/core';

/** Only idempotent, last-write-wins actions are queued; sales and payments always need the server. */
export type OutboxInput =
  | { type: 'fulfillment'; orderId: string; to: Fulfillment }
  | { type: 'availability'; itemId: string; available: boolean };

export type OutboxOp = OutboxInput & { id: string };

const KEY = 'mockpos:outbox';

const sameTarget = (a: OutboxInput, b: OutboxInput) =>
  a.type === b.type &&
  (a.type === 'fulfillment'
    ? a.orderId === (b as typeof a).orderId
    : a.itemId === (b as typeof a).itemId);

interface OutboxState {
  ops: OutboxOp[];
  /** Goes up each time the queue is cleared, i.e. when the app moves to another server. */
  epoch: number;
  load(): Promise<void>;
  /** Pass the epoch the action started in, so one that fails late never reaches another server. */
  enqueue(op: OutboxInput, epoch?: number): Promise<void>;
  /** Replays queued actions in order; stops at the first network failure. Returns how many were applied. */
  flush(api: PosApi): Promise<number>;
  clear(): Promise<void>;
}

async function persist(ops: OutboxOp[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(ops)).catch(() => undefined);
}

let flushing = false;

export const useOutbox = create<OutboxState>((set, get) => ({
  ops: [],
  epoch: 0,
  async load() {
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    try {
      const ops = raw ? (JSON.parse(raw) as OutboxOp[]) : [];
      if (ops.length > 0) set({ ops });
    } catch {
      // Ignore a corrupt queue rather than blocking the app.
    }
  },
  async enqueue(op, epoch = get().epoch) {
    if (epoch !== get().epoch) return;
    // A newer tap on the same order/item supersedes the older queued one.
    const ops = [...get().ops.filter((o) => !sameTarget(o, op)), { ...op, id: newId('ob') }];
    set({ ops });
    await persist(ops);
  },
  async flush(api) {
    if (flushing || get().ops.length === 0) return 0;
    flushing = true;
    let applied = 0;
    try {
      for (const op of [...get().ops]) {
        try {
          if (op.type === 'fulfillment') await api.setFulfillment(op.orderId, op.to);
          else await api.setItemAvailability(op.itemId, op.available);
        } catch (err) {
          // Still offline: keep the rest. Any other error (e.g. order voided meanwhile) drops the op.
          if (isPosError(err) && err.code === 'NETWORK_ERROR') break;
        }
        const ops = get().ops.filter((o) => o.id !== op.id);
        set({ ops });
        await persist(ops);
        applied += 1;
      }
    } finally {
      flushing = false;
    }
    return applied;
  },
  async clear() {
    set({ ops: [], epoch: get().epoch + 1 });
    await AsyncStorage.removeItem(KEY).catch(() => undefined);
  },
}));

interface LinkState {
  online: boolean;
  setOnline(online: boolean): void;
}

/** Whether the server is currently reachable (always true in offline demo mode). */
export const useLink = create<LinkState>((set) => ({
  online: true,
  setOnline: (online) => set({ online }),
}));
