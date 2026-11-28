import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { formatDateTime, type StockRow, type StockStatus } from '@mockpos/core';
import { useFormat, useInventory, usePosMutation } from '../src/hooks/queries';
import { AppText, Badge, Button, Card, Chip, EmptyState, TextField } from '../src/ui/components';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { Sheet } from '../src/ui/Sheet';
import { space } from '../src/ui/theme';

const TONE: Record<StockStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  ok: 'success',
  low: 'warning',
  out: 'danger',
  untracked: 'neutral',
};
const LABEL: Record<StockStatus, string> = {
  ok: 'In stock',
  low: 'Low',
  out: 'Sold out',
  untracked: 'Not tracked',
};
type Mode = 'delivery' | 'waste' | 'count';
const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: 'delivery', label: 'Delivery', hint: 'Adds stock that arrived.' },
  { value: 'waste', label: 'Waste', hint: 'Removes spoiled or dropped stock.' },
  { value: 'count', label: 'Stock count', hint: 'Sets the exact amount on the shelf.' },
];

export default function InventoryScreen() {
  const query = useInventory();
  const { locale, timezone } = useFormat();
  const [row, setRow] = useState<StockRow | undefined>(undefined);
  const [onlyLow, setOnlyLow] = useState(false);

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.sm,
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <QueryBoundary query={query}>
        {(inv) => {
          const tracked = inv.rows.filter((r) => r.status !== 'untracked');
          const shown = onlyLow ? tracked.filter((r) => r.status !== 'ok') : tracked;
          const reorder = tracked.filter((r) => r.reorder > 0);
          return (
            <>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Chip label="All tracked" selected={!onlyLow} onPress={() => setOnlyLow(false)} />
                <Chip
                  label={`Needs attention (${tracked.filter((r) => r.status !== 'ok').length})`}
                  selected={onlyLow}
                  onPress={() => setOnlyLow(true)}
                />
              </View>
              {tracked.length === 0 ? (
                <EmptyState
                  icon="cube-outline"
                  title="Nothing tracked"
                  message="Set a stock count on a menu item or option to track it here."
                />
              ) : null}
              {shown.map((r) => (
                <Card
                  key={`${r.targetType}:${r.targetId}`}
                  onPress={() => setRow(r)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
                >
                  <View style={{ flex: 1 }}>
                    <AppText bold>{r.name}</AppText>
                    <AppText variant="caption">
                      {r.group} · par {r.parLevel}
                      {r.reorder > 0 ? ` · order ${r.reorder}` : ''}
                    </AppText>
                  </View>
                  <AppText variant="heading">{r.stock ?? '-'}</AppText>
                  <Badge label={LABEL[r.status]} tone={TONE[r.status]} />
                </Card>
              ))}
              {reorder.length > 0 ? (
                <Card style={{ gap: 2 }}>
                  <AppText variant="label">Reorder list</AppText>
                  {reorder.map((r) => (
                    <AppText key={`${r.targetType}:${r.targetId}`} variant="caption">
                      {r.reorder} × {r.name}
                    </AppText>
                  ))}
                </Card>
              ) : null}
              {inv.movements.length > 0 ? (
                <Card style={{ gap: 4 }}>
                  <AppText variant="label">Recent movements</AppText>
                  {inv.movements.slice(0, 15).map((m) => (
                    <AppText key={m.id} variant="caption">
                      {formatDateTime(m.at, locale, timezone)} · {m.name} {m.delta > 0 ? '+' : ''}
                      {m.delta} → {m.balance} ({m.type}
                      {m.reason ? `: ${m.reason}` : ''})
                    </AppText>
                  ))}
                </Card>
              ) : null}
            </>
          );
        }}
      </QueryBoundary>
      <AdjustSheet row={row} onClose={() => setRow(undefined)} />
    </ScrollView>
  );
}

function AdjustSheet({ row, onClose }: { row: StockRow | undefined; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('delivery');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!row) return;
    setMode('delivery');
    setQty('');
    setReason('');
  }, [row]);

  const save = usePosMutation(
    (api, input: Parameters<typeof api.adjustStock>[0]) => api.adjustStock(input),
    {
      invalidate: [['inventory'], ['catalog']],
      successMessage: 'Stock updated',
      onSuccess: onClose,
    },
  );
  const quantity = Number.parseInt(qty, 10);

  return (
    <Sheet
      visible={!!row}
      onClose={onClose}
      title={row ? `${row.name} (${row.stock ?? 0} on hand)` : 'Adjust stock'}
      footer={
        <Button
          title="Save"
          disabled={!Number.isFinite(quantity) || quantity < 0}
          loading={save.pending}
          onPress={() =>
            row &&
            void save.run({
              targetType: row.targetType,
              targetId: row.targetId,
              mode,
              quantity,
              reason,
            })
          }
        />
      }
    >
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        {MODES.map((m) => (
          <Chip
            key={m.value}
            label={m.label}
            selected={mode === m.value}
            onPress={() => setMode(m.value)}
          />
        ))}
      </View>
      <AppText variant="caption">{MODES.find((m) => m.value === mode)?.hint}</AppText>
      <TextField
        label="Quantity"
        value={qty}
        onChangeText={(v) => setQty(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={6}
      />
      <TextField
        label="Reason (optional)"
        value={reason}
        onChangeText={setReason}
        placeholder="e.g. Supplier delivery, spilt milk"
        maxLength={120}
      />
    </Sheet>
  );
}
