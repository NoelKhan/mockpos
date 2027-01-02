import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { isPosError, newId, type Fulfillment, type PosApi } from '@mockpos/core';

/** Only idempotent, last-write-wins actions are queued; sales and payments always need the server. */
export type OutboxInput =
  | { type: 'fulfillment'; orderId: string; to: Fulfillment }
  | { type: 'availability'; itemId: string; available: boolean };

/** `server` is missing on changes queued by older versions, which only ever kept one server's. */
export type OutboxOp = OutboxInput & { id: string; server?: string };

const KEY = 'mockpos:outbox';

const sameTarget = (a: OutboxInput, b: OutboxInput) =>
  a.type === b.type &&
  (a.type === 'fulfillment'
    ? a.orderId === (b as typeof a).orderId
    : a.itemId === (b as typeof a).itemId);

interface OutboxState {
  ops: OutboxOp[];
  /** The server the queue is for. Changes made on any other server are never kept or sent. */
  server: string;
  load(server: string): Promise<void>;
  /** Pass the server the action was meant for, so one that fails late never reaches another. */
  enqueue(op: OutboxInput, server?: string): Promise<void>;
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
  server: '',
  async load(server) {
    const mine = (ops: OutboxOp[]) => ops.filter((o) => (o.server ?? server) === server);
    set({ server, ops: mine(get().ops) });
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    try {
      const ops = raw ? (JSON.parse(raw) as OutboxOp[]) : [];
      if (get().ops.length === 0 && get().server === server) {
        const kept = mine(ops).map((o) => ({ ...o, server }));
        set({ ops: kept });
        // Save the label too, so an older version's changes cannot be taken for another server's.
        if (ops.some((o) => !o.server)) await persist(kept);
      }
    } catch {
      // Ignore a corrupt queue rather than blocking the app.
    }
  },
  async enqueue(op, server = get().server) {
    if (server !== get().server) return;
    // A newer tap on the same order/item supersedes the older queued one.
    const ops = [
      ...get().ops.filter((o) => !sameTarget(o, op)),
      { ...op, id: newId('ob'), server },
    ];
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
          // The same goes for a sign-out halfway; they are sent after the next sign-in.
          if (isPosError(err) && ['NETWORK_ERROR', 'UNAUTHORIZED'].includes(err.code)) break;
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
    set({ ops: [] });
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
