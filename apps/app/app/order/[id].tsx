import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  can,
  formatDateTime,
  formatOrderNumber,
  remainingUnits,
  type Fulfillment,
  type Order,
} from '@mockpos/core';
import { ORDER_KEYS, useFormat, useOrder, usePosMutation } from '../../src/hooks/queries';
import { RefundSheet } from '../../src/features/orders/RefundSheet';
import { usePos } from '../../src/services/pos';
import { useCart } from '../../src/state/cart';
import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  Row,
  SegmentedControl,
} from '../../src/ui/components';
import { useFeedback } from '../../src/ui/feedback';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import {
  FULFILLMENT_LABEL,
  FULFILLMENT_TONE,
  STATUS_LABEL,
  STATUS_TONE,
} from '../../src/ui/orderUi';
import { colors, space } from '../../src/ui/theme';

const FLOW: Fulfillment[] = ['queued', 'preparing', 'ready', 'completed'];

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useOrder(id);
  return <QueryBoundary query={query}>{(order) => <OrderDetail order={order} />}</QueryBoundary>;
}

function OrderDetail({ order }: { order: Order }) {
  const router = useRouter();
  const { session } = usePos();
  const role = session?.staff.role;
  const { money, locale, timezone } = useFormat();
  const { prompt, confirm } = useFeedback();
  const loadCart = useCart((s) => s.loadFromOrder);
  const [refundOpen, setRefundOpen] = useState(false);

  const fulfil = usePosMutation((api, f: Fulfillment) => api.setFulfillment(order.id, f), {
    invalidate: ORDER_KEYS,
  });
  const voidIt = usePosMutation((api, reason: string) => api.voidOrder(order.id, reason), {
    invalidate: ORDER_KEYS,
    successMessage: 'Order voided',
  });
  const refund = usePosMutation((api, reason: string) => api.refundOrder(order.id, reason), {
    invalidate: ORDER_KEYS,
    successMessage: 'Order refunded',
  });

  const live = order.status === 'open' || order.status === 'paid';
  const hasPayments = order.payments.length > 0;

  const onVoid = async () => {
    const reason = await prompt({
      title: 'Void this order?',
      message: 'Voiding cancels an unpaid order. A reason is required.',
      confirmLabel: 'Void order',
      destructive: true,
      input: { placeholder: 'e.g. Customer left' },
    });
    if (reason) await voidIt.run(reason);
  };

  const onRefund = async () => {
    const reason = await prompt({
      title: `Refund ${money(order.paidTotal + order.tipTotal)}?`,
      message: 'Refunds the full amount including tip. Cash refunds reduce the drawer total.',
      confirmLabel: 'Refund',
      destructive: true,
      input: { placeholder: 'e.g. Wrong drink' },
    });
    if (reason) await refund.run(reason);
  };

  const onEdit = async () => {
    if (
      useCart.getState().lines.length > 0 &&
      !(await confirm({
        title: 'Replace current order?',
        message: 'The order being built on the register will be discarded.',
        confirmLabel: 'Replace',
        destructive: true,
      }))
    )
      return;
    loadCart(order);
    router.dismissTo('/');
  };

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.md,
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <Card style={{ gap: space.sm }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <AppText variant="title">{formatOrderNumber(order.number)}</AppText>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Badge label={STATUS_LABEL[order.status]} tone={STATUS_TONE[order.status]} />
            {live ? (
              <Badge
                label={FULFILLMENT_LABEL[order.fulfillment]}
                tone={FULFILLMENT_TONE[order.fulfillment]}
              />
            ) : null}
          </View>
        </View>
        <AppText variant="caption">
          {order.type === 'dine_in'
            ? `Dine-in${order.tableLabel ? ` · Table ${order.tableLabel}` : ''}`
            : 'Takeaway'}
          {order.customerName ? ` · ${order.customerName}` : ''}
        </AppText>
        <AppText variant="caption">
          By {order.staffName} · {formatDateTime(order.createdAt, locale, timezone)}
        </AppText>
        {order.invoiceNumber ? (
          <AppText variant="caption">Invoice {order.invoiceNumber}</AppText>
        ) : null}
        {order.voidReason ? (
          <AppText variant="caption" color={colors.danger}>
            Voided: {order.voidReason}
          </AppText>
        ) : null}
        {order.buyer.name || order.buyer.taxId ? (
          <AppText variant="caption">
            Billed to {order.buyer.name || order.buyer.taxId}
            {order.buyer.taxId && order.buyer.name ? ` (${order.buyer.taxId})` : ''}
          </AppText>
        ) : null}
        {order.promo ? (
          <AppText variant="caption" color={colors.info}>
            Happy hour: {order.promo.name} ({order.promo.percent}% off, {money(order.promo.amount)})
          </AppText>
        ) : null}
        {order.loyalty.redeemed ? (
          <AppText variant="caption" color={colors.success}>
            Loyalty reward used: {money(order.loyalty.rewardValue)} off
          </AppText>
        ) : null}
        {order.loyalty.earned > 0 ? (
          <AppText variant="caption">Stamps earned: {order.loyalty.earned}</AppText>
        ) : null}
        {order.refunds.map((r) => (
          <View key={r.id} style={{ gap: 2 }}>
            <AppText variant="caption" color={colors.danger}>
              Refunded {money(r.amount + r.tip)}: {r.reason}
            </AppText>
            {r.creditNoteNumber ? (
              <Button
                size="sm"
                variant="ghost"
                title={`Credit note ${r.creditNoteNumber}`}
                onPress={() => router.push(`/invoice/${order.id}?refund=${r.id}`)}
              />
            ) : null}
          </View>
        ))}
      </Card>

      <Card>
        {order.lines.map((l) => (
          <View key={l.id} style={{ paddingVertical: space.xs }}>
            <Row
              left={
                <AppText bold style={{ flex: 1 }}>
                  {l.quantity} × {l.name}
                </AppText>
              }
              right={money(l.lineTotal)}
            />
            {l.modifiers.length > 0 ? (
              <AppText variant="caption">{l.modifiers.map((m) => m.name).join(', ')}</AppText>
            ) : null}
            {l.note ? (
              <AppText variant="caption" color={colors.accent}>
                Note: {l.note}
              </AppText>
            ) : null}
          </View>
        ))}
        <Divider />
        <Row left="Subtotal" right={money(order.totals.subtotal)} muted />
        {order.totals.discount > 0 ? (
          <Row
            left={`Discount${order.discount?.reason ? ` (${order.discount.reason})` : ''}`}
            right={`-${money(order.totals.discount)}`}
            muted
          />
        ) : null}
        {order.totals.tax > 0 ? (
          <Row
            left={`${order.totals.taxMode === 'inclusive' ? 'incl. ' : ''}tax ${order.totals.taxRate}%`}
            right={money(order.totals.tax)}
            muted
          />
        ) : null}
        <Row left="Total" right={money(order.totals.total)} bold />
        {order.tipTotal > 0 ? <Row left="Tips" right={money(order.tipTotal)} muted /> : null}
        {order.status === 'open' && order.balanceDue !== order.totals.total ? (
          <Row left="Balance due" right={money(order.balanceDue)} bold />
        ) : null}
      </Card>

      {hasPayments ? (
        <Card>
          <AppText variant="label">Payments</AppText>
          {order.payments.map((p) => (
            <View key={p.id} style={{ paddingVertical: space.xs }}>
              <Row
                left={`${p.method.toUpperCase()}${p.reference ? ` · ${p.reference}` : ''}`}
                right={money(p.amount + p.tip)}
              />
              <AppText variant="caption">
                {p.tip > 0 ? `incl. ${money(p.tip)} tip · ` : ''}
                {p.method === 'cash' && p.tendered > 0
                  ? `tendered ${money(p.tendered)}, change ${money(p.change)} · `
                  : ''}
                {formatDateTime(p.createdAt, locale, timezone)}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      {live && can(role, 'fulfill') ? (
        <Card style={{ gap: space.sm }}>
          <AppText variant="label">Bar / kitchen status</AppText>
          <SegmentedControl<Fulfillment>
            options={FLOW.map((f) => ({ value: f, label: FULFILLMENT_LABEL[f] }))}
            value={order.fulfillment}
            onChange={(f) => void fulfil.run(f)}
          />
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        {order.status === 'open' && can(role, 'sale') ? (
          <Button
            title={hasPayments ? `Take payment (${money(order.balanceDue)} due)` : 'Take payment'}
            size="lg"
            icon="card-outline"
            onPress={() => router.push(`/checkout/${order.id}`)}
          />
        ) : null}
        {order.status === 'open' && !hasPayments && can(role, 'sale') ? (
          <Button title="Edit order" icon="create-outline" variant="secondary" onPress={onEdit} />
        ) : null}
        {order.status === 'paid' || order.status === 'refunded' ? (
          <Button
            title="View invoice"
            icon="document-text-outline"
            variant="secondary"
            onPress={() => router.push(`/invoice/${order.id}`)}
          />
        ) : null}
        {order.status === 'open' && !hasPayments && can(role, 'void') ? (
          <Button
            title="Void order"
            icon="close-circle-outline"
            variant="secondary"
            loading={voidIt.pending}
            onPress={onVoid}
          />
        ) : null}
        {hasPayments &&
        (order.status === 'paid' || order.status === 'open') &&
        remainingUnits(order) > 0 &&
        can(role, 'refund') ? (
          <Button
            title="Refund"
            icon="return-down-back-outline"
            variant="danger"
            loading={refund.pending}
            onPress={() => (order.status === 'paid' ? setRefundOpen(true) : void onRefund())}
          />
        ) : null}
        {hasPayments &&
        (order.status === 'paid' || order.status === 'open') &&
        remainingUnits(order) > 0 &&
        !can(role, 'refund') ? (
          <AppText variant="caption" align="center">
            Refunds need a manager sign-in.
          </AppText>
        ) : null}
      </View>
      <RefundSheet
        order={order}
        visible={refundOpen}
        onClose={() => setRefundOpen(false)}
        onDone={() => setRefundOpen(false)}
      />
    </ScrollView>
  );
}
