import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  businessDate,
  formatMoney,
  PosError,
  isPosError,
  type Fulfillment,
  type Order,
  type OrderFilter,
  type PosApi,
  type Settings,
} from '@mockpos/core';
import { useFeedback } from '../ui/feedback';
import { useLink, useOutbox, type OutboxInput } from '../services/outbox';
import { usePos } from '../services/pos';

const FALLBACK_SETTINGS: Pick<Settings, 'currency' | 'locale' | 'timezone'> = {
  currency: 'AUD',
  locale: 'en-AU',
  timezone: 'UTC',
};

/** Remembers the last good response so the menu still loads when the server is unreachable. */
function withOfflineCache<T>(cacheKey: string | null, fn: () => Promise<T>) {
  return async (): Promise<T> => {
    if (!cacheKey) return fn();
    try {
      const value = await fn();
      AsyncStorage.setItem(cacheKey, JSON.stringify(value)).catch(() => undefined);
      return value;
    } catch (err) {
      if (isPosError(err) && err.code === 'NETWORK_ERROR') {
        const saved = await AsyncStorage.getItem(cacheKey).catch(() => null);
        if (saved) return JSON.parse(saved) as T;
      }
      throw err;
    }
  };
}

function useCacheKey(name: string): string | null {
  const { connection } = usePos();
  return connection.mode === 'remote' ? `mockpos:cache:${connection.url}:${name}` : null;
}

export function useCatalog() {
  const { api, session } = usePos();
  const cacheKey = useCacheKey('catalog');
  return useQuery({
    queryKey: ['catalog'],
    queryFn: withOfflineCache(cacheKey, () => api.getCatalog()),
    enabled: !!session,
    staleTime: 15_000,
  });
}

export function useSettings() {
  const { api, session } = usePos();
  const cacheKey = useCacheKey('settings');
  return useQuery({
    queryKey: ['settings'],
    queryFn: withOfflineCache(cacheKey, () => api.getSettings()),
    enabled: !!session,
    staleTime: 60_000,
  });
}

export function useOrders(filter: OrderFilter = {}, opts: { poll?: boolean } = {}) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['orders', filter],
    queryFn: () => api.listOrders(filter),
    enabled: !!session,
    // Pushes (useLiveUpdates) do the real work; polling is only a safety net.
    refetchInterval: opts.poll ? 8000 : false,
    staleTime: 2000,
  });
}

export function useOrder(id: string | undefined) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api.getOrder(id as string),
    enabled: !!session && !!id,
  });
}

/** The invoice for an order, or one of its credit notes when `refundId` is given. */
export function useInvoice(id: string | undefined, refundId?: string) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['invoice', id, refundId ?? null],
    queryFn: () =>
      refundId ? api.getCreditNote(id as string, refundId) : api.getInvoice(id as string),
    enabled: !!session && !!id,
  });
}

export function useCompliance(id: string | undefined, refundId?: string, enabled = true) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['compliance', id, refundId ?? null],
    queryFn: () => api.getCompliance(id as string, refundId),
    enabled: !!session && !!id && enabled,
  });
}

export function useCustomers(search: string, enabled = true) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['customers', search],
    queryFn: () => api.listCustomers(search),
    enabled: !!session && enabled,
    placeholderData: (previous) => previous,
  });
}

export function useInventory() {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['inventory'],
    queryFn: () => api.getInventory(),
    enabled: !!session,
    refetchInterval: 30_000,
  });
}

export function useZReport(date: string | undefined) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['zreport', date],
    queryFn: () => api.getZReport(date),
    enabled: !!session && !!date,
  });
}

/** Customer-facing pickup screen: works without signing in. */
export function usePickupBoard() {
  const { api, ready } = usePos();
  return useQuery({
    queryKey: ['pickup-board'],
    queryFn: () => api.getPickupBoard(),
    enabled: ready,
    refetchInterval: 3000,
    retry: true,
  });
}

export function useShift() {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['shift'],
    queryFn: () => api.getCurrentShift(),
    enabled: !!session,
    refetchInterval: 15_000,
  });
}

export function useShiftHistory() {
  const { api, session } = usePos();
  return useQuery({ queryKey: ['shifts'], queryFn: () => api.listShifts(20), enabled: !!session });
}

export function useDailyReport(date: string | undefined) {
  const { api, session } = usePos();
  return useQuery({
    queryKey: ['report', date],
    queryFn: () => api.getDailyReport(date),
    enabled: !!session && !!date,
  });
}

export function useStaff() {
  const { api, session } = usePos();
  return useQuery({ queryKey: ['staff'], queryFn: () => api.listStaff(), enabled: !!session });
}

/** Money / date formatting bound to the venue's settings. */
export function useFormat() {
  const { data } = useSettings();
  const s = data ?? FALLBACK_SETTINGS;
  const money = useCallback(
    (cents: number) => formatMoney(cents, s.currency, s.locale),
    [s.currency, s.locale],
  );
  const today = useCallback(() => businessDate(new Date(), s.timezone), [s.timezone]);
  return {
    money,
    today,
    locale: s.locale,
    timezone: s.timezone,
    currency: s.currency,
    settings: data,
  };
}

interface MutationOptions<A, R> {
  invalidate?: QueryKey[];
  onSuccess?: (result: R) => void;
  successMessage?: string;
  /** Queue the action for later (and update the screen now) when the server can't be reached. */
  offline?: { op: (args: A) => OutboxInput; optimistic?: (qc: QueryClient, args: A) => void };
}

/**
 * Wraps an API call: shows errors as toasts, refreshes affected queries, and resolves to
 * undefined on failure so screens can just `if (!result) return;`.
 */
export function usePosMutation<A, R>(
  fn: (api: PosApi, args: A) => Promise<R>,
  opts: MutationOptions<A, R> = {},
) {
  const { api } = usePos();
  const qc = useQueryClient();
  const { toast, toastError } = useFeedback();
  const mutation = useMutation({
    onMutate: () => ({ server: useOutbox.getState().server }),
    mutationFn: (args: A) => {
      // Already known to be offline: queue straight away instead of waiting for request timeouts.
      if (opts.offline && !useLink.getState().online) {
        return Promise.reject(new PosError('NETWORK_ERROR', 'Offline'));
      }
      return fn(api, args);
    },
    onSuccess: (result) => {
      for (const key of opts.invalidate ?? []) qc.invalidateQueries({ queryKey: key });
      if (opts.successMessage) toast(opts.successMessage, 'success');
      opts.onSuccess?.(result);
    },
    onError: (err, args, started) => {
      const sameServer = started?.server === useOutbox.getState().server;
      if (opts.offline && sameServer && isPosError(err) && err.code === 'NETWORK_ERROR') {
        void useOutbox.getState().enqueue(opts.offline.op(args), started?.server);
        opts.offline.optimistic?.(qc, args);
        toast('Offline: saved and will sync when the connection is back', 'info');
        return;
      }
      toastError(err);
    },
  });
  const run = useCallback(
    async (args: A): Promise<R | undefined> => {
      try {
        return await mutation.mutateAsync(args);
      } catch {
        return undefined;
      }
    },
    [mutation],
  );
  return { run, pending: mutation.isPending };
}

export const ORDER_KEYS: QueryKey[] = [
  ['orders'],
  ['order'],
  ['invoice'],
  ['compliance'],
  ['shift'],
  ['report'],
  ['zreport'],
  ['inventory'],
  ['customers'],
  ['pickup-board'],
];
export const CATALOG_KEYS: QueryKey[] = [['catalog'], ['inventory']];

/** Instantly reflects a fulfillment change in cached order lists. */
export function applyFulfillment(qc: QueryClient, orderId: string, to: Fulfillment) {
  const patch = (o: Order) => (o.id === orderId ? { ...o, fulfillment: to } : o);
  qc.setQueriesData<Order[]>({ queryKey: ['orders'] }, (old) => old?.map(patch));
  qc.setQueryData<Order>(['order', orderId], (old) => (old ? patch(old) : old));
}
