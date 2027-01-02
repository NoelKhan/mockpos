import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PosError, type PosApi } from '@mockpos/core';
import { useOutbox } from './outbox';

vi.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => void store.set(k, v),
      removeItem: async (k: string) => void store.delete(k),
    },
  };
});

function fakeApi(impl: object): PosApi {
  return impl as unknown as PosApi;
}

beforeEach(async () => {
  await useOutbox.getState().clear();
});

describe('outbox', () => {
  it('keeps only the latest action per order or item', async () => {
    const { enqueue } = useOutbox.getState();
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'preparing' });
    await enqueue({ type: 'fulfillment', orderId: 'o2', to: 'ready' });
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'ready' });
    await enqueue({ type: 'availability', itemId: 'o1', available: false });
    const ops = useOutbox.getState().ops;
    expect(ops.map((o) => o.type)).toEqual(['fulfillment', 'fulfillment', 'availability']);
    expect(ops.find((o) => o.type === 'fulfillment' && o.orderId === 'o1')).toMatchObject({
      to: 'ready',
    });
  });

  it('replays in order and empties the queue', async () => {
    const calls: string[] = [];
    const api = fakeApi({
      setFulfillment: async (id: string, to: string) => void calls.push(`${id}:${to}`),
      setItemAvailability: async (id: string, a: boolean) => void calls.push(`${id}:${a}`),
    });
    const { enqueue, flush } = useOutbox.getState();
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'ready' });
    await enqueue({ type: 'availability', itemId: 'i1', available: false });
    expect(await flush(api)).toBe(2);
    expect(calls).toEqual(['o1:ready', 'i1:false']);
    expect(useOutbox.getState().ops).toHaveLength(0);
  });

  it('stops at a network failure and keeps the remaining actions', async () => {
    const api = fakeApi({
      setFulfillment: async () => {
        throw new PosError('NETWORK_ERROR', 'down');
      },
    });
    const { enqueue, flush } = useOutbox.getState();
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'ready' });
    await enqueue({ type: 'fulfillment', orderId: 'o2', to: 'ready' });
    expect(await flush(api)).toBe(0);
    expect(useOutbox.getState().ops).toHaveLength(2);
  });

  it('never restores or accepts changes that belong to another server', async () => {
    const op = { type: 'availability', itemId: 'i1', available: false } as const;
    await useOutbox.getState().load('http://a');
    await useOutbox.getState().enqueue(op);
    useOutbox.setState({ ops: [] }); // the app restarts: only the stored queue is left

    await useOutbox.getState().load('http://b');
    expect(useOutbox.getState().ops).toHaveLength(0);
    // A request sent to the old server that only now gives up.
    await useOutbox.getState().enqueue(op, 'http://a');
    expect(useOutbox.getState().ops).toHaveLength(0);

    await useOutbox.getState().load('http://a');
    expect(useOutbox.getState().ops).toHaveLength(1);
  });

  it('labels changes queued by an older version with the server they are first loaded on', async () => {
    const old = { id: 'ob1', type: 'availability', itemId: 'i1', available: false };
    await AsyncStorage.setItem('mockpos:outbox', JSON.stringify([old]));
    await useOutbox.getState().load('http://a');
    expect(useOutbox.getState().ops).toHaveLength(1);

    useOutbox.setState({ ops: [] }); // the app restarts
    await useOutbox.getState().load('http://b');
    expect(useOutbox.getState().ops).toHaveLength(0);

    // Still waiting for the server it was made on.
    await useOutbox.getState().load('http://a');
    expect(useOutbox.getState().ops).toMatchObject([{ id: 'ob1', server: 'http://a' }]);
  });

  it('keeps the queue when signing out interrupts a replay', async () => {
    const api = fakeApi({
      setFulfillment: async () => {
        throw new PosError('UNAUTHORIZED', 'Sign in first');
      },
    });
    const { enqueue, flush } = useOutbox.getState();
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'ready' });
    expect(await flush(api)).toBe(0);
    expect(useOutbox.getState().ops).toHaveLength(1);
  });

  it('drops actions the server rejects (e.g. the order was voided meanwhile)', async () => {
    const api = fakeApi({
      setFulfillment: async () => {
        throw new PosError('CONFLICT', 'Cannot update a void order');
      },
    });
    const { enqueue, flush } = useOutbox.getState();
    await enqueue({ type: 'fulfillment', orderId: 'o1', to: 'ready' });
    await flush(api);
    expect(useOutbox.getState().ops).toHaveLength(0);
  });
});
