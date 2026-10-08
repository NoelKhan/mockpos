import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { formatOrderNumber, type Fulfillment, type Order, type Station } from '@mockpos/core';
import { ORDER_KEYS, applyFulfillment, usePosMutation, useOrders } from '../../src/hooks/queries';
import { useNow, useScreenFocused } from '../../src/hooks/useFocus';
import { useLayout } from '../../src/hooks/useLayout';
import { AppText, Badge, Button, EmptyState, SegmentedControl } from '../../src/ui/components';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { FULFILLMENT_LABEL, minutesSince, modifierText } from '../../src/ui/orderUi';
import { colors, radius, space } from '../../src/ui/theme';

type StationFilter = 'all' | Station;
const COLUMNS: Fulfillment[] = ['queued', 'preparing', 'ready'];
const NEXT: Record<string, { to: Fulfillment; label: string }> = {
  queued: { to: 'preparing', label: 'Start' },
  preparing: { to: 'ready', label: 'Ready' },
  ready: { to: 'completed', label: 'Collected' },
};
const PREV: Record<string, Fulfillment> = { preparing: 'queued', ready: 'preparing' };

export default function BarScreen() {
  const focused = useScreenFocused();
  const { isWide } = useLayout();
  const now = useNow();
  const [station, setStation] = useState<StationFilter>('all');
  const [column, setColumn] = useState<Fulfillment>('queued');
  const query = useOrders({ statuses: ['open', 'paid'], fulfillments: COLUMNS }, { poll: focused });
  const move = usePosMutation(
    (api, a: { id: string; to: Fulfillment }) => api.setFulfillment(a.id, a.to),
    {
      invalidate: ORDER_KEYS,
      offline: {
        op: (a) => ({ type: 'fulfillment', orderId: a.id, to: a.to }),
        optimistic: (qc, a) => applyFulfillment(qc, a.id, a.to),
      },
    },
  );

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          padding: space.md,
          gap: space.sm,
          maxWidth: 720,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <SegmentedControl<StationFilter>
          options={[
            { value: 'all', label: 'All' },
            { value: 'bar', label: 'Bar' },
            { value: 'kitchen', label: 'Kitchen' },
          ]}
          value={station}
          onChange={setStation}
        />
      </View>
      <QueryBoundary query={query}>
        {(all) => {
          // Oldest first so the longest-waiting ticket is always at the top.
          const orders = [...all]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .filter((o) => station === 'all' || o.lines.some((l) => l.station === station));
          const byColumn = (f: Fulfillment) => orders.filter((o) => o.fulfillment === f);
          const renderColumn = (f: Fulfillment) => {
            const list = byColumn(f);
            return list.length === 0 ? (
              <EmptyState
                icon="checkmark-done-outline"
                title={f === 'queued' ? 'Nothing waiting' : 'Empty'}
              />
            ) : (
              list.map((o) => (
                <Ticket
                  key={o.id}
                  order={o}
                  station={station}
                  now={now}
                  busy={move.pending}
                  onMove={(to) => void move.run({ id: o.id, to })}
                />
              ))
            );
          };

          if (isWide) {
            return (
              <View style={{ flex: 1, flexDirection: 'row', gap: space.md, padding: space.md }}>
                {COLUMNS.map((f) => (
                  <View key={f} style={{ flex: 1 }}>
                    <AppText variant="label" style={{ marginBottom: space.sm }}>
                      {FULFILLMENT_LABEL[f]} ({byColumn(f).length})
                    </AppText>
                    <ScrollView contentContainerStyle={{ gap: space.sm }}>
                      {renderColumn(f)}
                    </ScrollView>
                  </View>
                ))}
              </View>
            );
          }
          return (
            <View style={{ flex: 1 }}>
              <View style={{ paddingHorizontal: space.md }}>
                <SegmentedControl<Fulfillment>
                  options={COLUMNS.map((f) => ({
                    value: f,
                    label: FULFILLMENT_LABEL[f],
                    badge: byColumn(f).length,
                  }))}
                  value={column}
                  onChange={setColumn}
                />
              </View>
              <ScrollView contentContainerStyle={{ padding: space.md, gap: space.sm }}>
                {renderColumn(column)}
              </ScrollView>
            </View>
          );
        }}
      </QueryBoundary>
    </View>
  );
}

function Ticket({
  order,
  station,
  now,
  busy,
  onMove,
}: {
  order: Order;
  station: StationFilter;
  now: number;
  busy: boolean;
  onMove: (to: Fulfillment) => void;
}) {
  const mins = minutesSince(order.createdAt, now);
  const urgency = mins >= 10 ? colors.danger : mins >= 5 ? colors.warning : colors.success;
  const lines = order.lines.filter((l) => station === 'all' || l.station === station);
  const next = NEXT[order.fulfillment];
  const prev = PREV[order.fulfillment];
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.border,
        borderLeftWidth: 6,
        borderLeftColor: urgency,
        padding: space.md,
        gap: space.sm,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="title" style={{ fontSize: 24 }}>
          {formatOrderNumber(order.number)}
          {order.customerName ? ` ${order.customerName}` : ''}
        </AppText>
        <AppText bold color={urgency}>
          {mins} min
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Badge
          label={
            order.type === 'dine_in'
              ? `Dine-in${order.tableLabel ? ` ${order.tableLabel}` : ''}`
              : 'Takeaway'
          }
          tone="info"
        />
        {order.status === 'open' ? <Badge label="Unpaid" tone="warning" /> : null}
      </View>
      {lines.map((l) => (
        <View key={l.id}>
          <AppText bold style={{ fontSize: 17 }}>
            {l.quantity}× {l.name}
          </AppText>
          {l.modifiers.length > 0 ? (
            <AppText color={colors.textMuted}>{modifierText(l)}</AppText>
          ) : null}
          {l.note ? (
            <AppText bold color={colors.accent}>
              ⚠ {l.note}
            </AppText>
          ) : null}
        </View>
      ))}
      {order.note ? (
        <AppText bold color={colors.accent}>
          Order note: {order.note}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {prev ? (
          <Button
            title="Back"
            variant="secondary"
            disabled={busy}
            onPress={() => onMove(prev)}
            style={{ flex: 1 }}
          />
        ) : null}
        {next ? (
          <Button
            title={next.label}
            variant={next.to === 'completed' ? 'success' : 'primary'}
            disabled={busy}
            onPress={() => onMove(next.to)}
            style={{ flex: 2 }}
          />
        ) : null}
      </View>
    </View>
  );
}
