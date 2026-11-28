import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  PosError,
  planRefund,
  type Order,
  type PaymentMethod,
  type RefundInput,
  type RefundPlan,
} from '@mockpos/core';
import { ORDER_KEYS, useFormat, usePosMutation } from '../../hooks/queries';
import { AppText, Button, Card, Chip, Row, Stepper, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { ToggleRow } from '../../ui/ToggleRow';
import { colors, space } from '../../ui/theme';

interface Props {
  order: Order;
  visible: boolean;
  onClose: () => void;
  onDone: (order: Order) => void;
}

const remaining = (order: Order, lineId: string, quantity: number) =>
  quantity -
  order.refunds
    .flatMap((r) => r.lines)
    .filter((l) => l.lineId === lineId)
    .reduce((t, l) => t + l.quantity, 0);

/** Pick items and quantities to refund; shows the exact money and tax that will be returned. */
export function RefundSheet({ order, visible, onClose, onDone }: Props) {
  const { money } = useFormat();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [restock, setRestock] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!visible) return;
    const hasCard = order.payments.some((p) => p.method === 'card');
    setMethod(hasCard ? 'card' : 'cash');
    setQty(Object.fromEntries(order.lines.map((l) => [l.id, remaining(order, l.id, l.quantity)])));
    setRestock(false);
    setReason('');
  }, [visible, order]);

  const selected = order.lines
    .map((l) => ({ lineId: l.id, quantity: qty[l.id] ?? 0 }))
    .filter((l) => l.quantity > 0);

  const plan = useMemo<RefundPlan | null>(() => {
    if (selected.length === 0) return null;
    try {
      return planRefund(order, selected);
    } catch (err) {
      return err instanceof PosError ? null : null;
    }
    // `selected` is derived from `qty` and `order`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qty, order]);

  const refund = usePosMutation((api, input: RefundInput) => api.refundOrder(order.id, input), {
    invalidate: ORDER_KEYS,
    successMessage: 'Refund issued',
    onSuccess: (updated) => onDone(updated),
  });

  const tip = plan?.final ? order.tipTotal - order.refunds.reduce((t, r) => t + r.tip, 0) : 0;
  const tracked = order.stockApplied;

  return (
    <Sheet
      visible={visible}
      large
      onClose={onClose}
      title="Refund"
      footer={
        <Button
          title={plan ? `Refund ${money(plan.amount + tip)}` : 'Choose items to refund'}
          variant="danger"
          disabled={!plan || !reason.trim()}
          loading={refund.pending}
          onPress={() =>
            void refund.run({
              reason: reason.trim(),
              method,
              lines: selected,
              restock,
            })
          }
        />
      }
    >
      <AppText variant="caption">
        Set how many of each item to refund. A credit (adjustment) note is issued for the refund.
      </AppText>
      {order.lines.map((l) => {
        const left = remaining(order, l.id, l.quantity);
        return (
          <Card
            key={l.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              opacity: left === 0 ? 0.45 : 1,
            }}
          >
            <View style={{ flex: 1 }}>
              <AppText bold>{l.name}</AppText>
              <AppText variant="caption">
                {l.modifiers.map((m) => m.name).join(', ') || 'No options'} · {left} of {l.quantity}{' '}
                left
              </AppText>
            </View>
            {left > 0 ? (
              <Stepper
                min={0}
                max={left}
                value={qty[l.id] ?? 0}
                onChange={(v) => setQty((q) => ({ ...q, [l.id]: v }))}
              />
            ) : (
              <AppText variant="caption">Refunded</AppText>
            )}
          </Card>
        );
      })}

      {plan ? (
        <Card style={{ gap: 2 }}>
          <Row left="Goods and tax" right={money(plan.amount)} />
          <Row left="of which tax" right={money(plan.tax)} muted />
          {tip > 0 ? <Row left="Tip returned" right={money(tip)} muted /> : null}
          <Row left="Total to return" right={money(plan.amount + tip)} bold />
          {plan.final ? (
            <AppText variant="caption">This refunds everything that is left on the order.</AppText>
          ) : null}
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <AppText variant="label">Refund to</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {(['card', 'cash', 'other'] as const).map((m) => (
            <Chip
              key={m}
              label={m[0]?.toUpperCase() + m.slice(1)}
              selected={method === m}
              onPress={() => setMethod(m)}
            />
          ))}
        </View>
        <AppText variant="caption" color={colors.textMuted}>
          Cash refunds reduce the drawer total. Card refunds go back to the customer's card.
        </AppText>
      </View>

      {tracked ? (
        <ToggleRow
          label="Return items to stock"
          hint="Only for unopened, resaleable items."
          value={restock}
          onChange={setRestock}
        />
      ) : null}
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="e.g. Wrong drink, dropped, customer complaint"
        maxLength={200}
      />
    </Sheet>
  );
}
