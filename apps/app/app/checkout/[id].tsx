import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  formatOrderNumber,
  parseMoney,
  type CardDetails,
  type CardEntry,
  type Order,
  type PaymentMethod,
  type Settings,
  type Shift,
} from '@mockpos/core';
import {
  ORDER_KEYS,
  useFormat,
  useOrder,
  usePosMutation,
  useSettings,
  useShift,
} from '../../src/hooks/queries';
import { TerminalSheet } from '../../src/features/checkout/TerminalSheet';
import { useLayout } from '../../src/hooks/useLayout';
import { TEST_CARDS } from '../../src/services/terminal';
import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  Row,
  SegmentedControl,
  TextField,
} from '../../src/ui/components';
import { useFeedback } from '../../src/ui/feedback';
import { Keypad } from '../../src/ui/Keypad';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { colors, font, space } from '../../src/ui/theme';

function cashOptions(due: number): number[] {
  const steps = [500, 1000, 2000, 5000, 10000];
  const options = new Set<number>();
  for (const s of steps) options.add(Math.ceil(due / s) * s);
  return [...options]
    .filter((v) => v > due)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

export default function CheckoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);
  const settings = useSettings();
  const shift = useShift();
  return (
    <QueryBoundary query={order}>
      {(o) => (
        <QueryBoundary query={settings}>
          {(s) => (
            <Checkout
              order={o}
              settings={s}
              shift={shift.data ?? null}
              shiftLoaded={shift.isSuccess}
            />
          )}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

function Checkout({
  order,
  settings,
  shift,
  shiftLoaded,
}: {
  order: Order;
  settings: Settings;
  shift: Shift | null;
  shiftLoaded: boolean;
}) {
  const router = useRouter();
  const { isWide } = useLayout();
  const { money } = useFormat();
  const { toast } = useFeedback();

  const [split, setSplit] = useState(1);
  const [tipMode, setTipMode] = useState<'none' | number | 'custom'>('none');
  const [customTip, setCustomTip] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [digits, setDigits] = useState('');
  const [entry, setEntry] = useState<CardEntry>('tap');
  const [cardId, setCardId] = useState('visa');
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [reference, setReference] = useState('');
  const testCard = TEST_CARDS.find((c) => c.id === cardId) ?? TEST_CARDS[0]!;

  const pay = usePosMutation(
    (api, p: Parameters<typeof api.payOrder>[1]) => api.payOrder(order.id, p),
    { invalidate: ORDER_KEYS },
  );

  if (order.status !== 'open') {
    return (
      <EmptyState
        icon="checkmark-circle-outline"
        title={`Order ${formatOrderNumber(order.number)} is ${order.status}`}
        action={
          <Button title="View invoice" onPress={() => router.replace(`/invoice/${order.id}`)} />
        }
      />
    );
  }

  const balance = order.balanceDue;
  const amount = split <= 1 ? balance : Math.min(balance, Math.ceil(balance / split));
  const tip =
    tipMode === 'none'
      ? 0
      : tipMode === 'custom'
        ? (parseMoney(customTip) ?? 0)
        : Math.round((amount * tipMode) / 100);
  const due = amount + tip;
  const tendered = digits ? parseInt(digits, 10) : 0;
  const change = method === 'cash' && tendered > 0 ? tendered - due : 0;
  const blockedByShift = settings.requireOpenShift && shiftLoaded && !shift;
  const shortCash = method === 'cash' && tendered > 0 && tendered < due;

  const submit = async (card?: CardDetails) => {
    const updated = await pay.run({
      method,
      amount,
      tip,
      tendered: method === 'cash' ? tendered || due : 0,
      reference: card ? `${card.brand} ${card.last4} ${card.entry}` : reference.trim(),
      ...(card ? { card } : {}),
    });
    if (!updated) return;
    if (updated.status === 'paid') {
      router.replace(`/invoice/${updated.id}?fresh=1`);
    } else {
      toast(`Payment taken. ${money(updated.balanceDue)} still due.`, 'success');
      setSplit(1);
      setDigits('');
      setTipMode('none');
    }
  };

  // Card payments go through the simulated terminal first; cash and other are recorded directly.
  const charge = () => (method === 'card' ? setTerminalOpen(true) : void submit());

  const summary = (
    <View style={{ gap: space.md, flex: 1 }}>
      <Card>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="heading">Order {formatOrderNumber(order.number)}</AppText>
          <Badge
            label={
              order.type === 'dine_in'
                ? `Dine-in${order.tableLabel ? ` · ${order.tableLabel}` : ''}`
                : 'Takeaway'
            }
            tone="info"
          />
        </View>
        {order.customerName ? <AppText variant="caption">For {order.customerName}</AppText> : null}
        <Divider />
        {order.lines.map((l) => (
          <Row
            key={l.id}
            left={
              <AppText style={{ flex: 1 }}>
                {l.quantity} × {l.name}
              </AppText>
            }
            right={money(l.lineTotal)}
          />
        ))}
        <Divider />
        <Row left="Subtotal" right={money(order.totals.subtotal)} muted />
        {order.totals.discount > 0 ? (
          <Row left="Discount" right={`-${money(order.totals.discount)}`} muted />
        ) : null}
        {order.totals.tax > 0 ? (
          <Row
            left={`${order.totals.taxMode === 'inclusive' ? 'incl. ' : ''}${settings.taxName} ${settings.taxRate}%`}
            right={money(order.totals.tax)}
            muted
          />
        ) : null}
        <Row left="Order total" right={money(order.totals.total)} bold />
        {order.paidTotal > 0 ? (
          <Row left="Paid so far" right={money(order.paidTotal)} muted />
        ) : null}
        {order.paidTotal > 0 ? <Row left="Balance due" right={money(balance)} bold /> : null}
      </Card>

      <Card style={{ gap: space.sm }}>
        <AppText variant="label">Split the bill</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          {[1, 2, 3, 4].map((n) => (
            <Chip
              key={n}
              label={n === 1 ? 'Pay in full' : `1 of ${n}`}
              selected={split === n}
              onPress={() => setSplit(n)}
            />
          ))}
        </View>
        <AppText variant="label" style={{ marginTop: space.sm }}>
          Tip
        </AppText>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Chip label="No tip" selected={tipMode === 'none'} onPress={() => setTipMode('none')} />
          {settings.tipPresets.map((p) => (
            <Chip key={p} label={`${p}%`} selected={tipMode === p} onPress={() => setTipMode(p)} />
          ))}
          <Chip
            label="Custom"
            selected={tipMode === 'custom'}
            onPress={() => setTipMode('custom')}
          />
        </View>
        {tipMode === 'custom' ? (
          <TextField
            value={customTip}
            onChangeText={setCustomTip}
            keyboardType="decimal-pad"
            placeholder="Tip amount, e.g. 2.50"
          />
        ) : null}
      </Card>
    </View>
  );

  const payment = (
    <View style={{ gap: space.md, flex: 1 }}>
      <Card style={{ alignItems: 'center', gap: 2 }}>
        <AppText variant="label">Charging now</AppText>
        <AppText style={{ fontSize: font.huge, fontWeight: '800' }}>{money(due)}</AppText>
        {tip > 0 ? (
          <AppText variant="caption">
            {money(amount)} + {money(tip)} tip
          </AppText>
        ) : null}
      </Card>

      {blockedByShift ? (
        <Card style={{ backgroundColor: colors.warningSoft, gap: space.sm }}>
          <AppText bold color={colors.warning}>
            No shift is open
          </AppText>
          <AppText variant="caption">
            Open the cash drawer with a starting float before taking payments.
          </AppText>
          <Button title="Open shift" variant="secondary" onPress={() => router.push('/shift')} />
        </Card>
      ) : null}

      <SegmentedControl
        options={[
          { value: 'card', label: 'Card' },
          { value: 'cash', label: 'Cash' },
          { value: 'other', label: 'Other' },
        ]}
        value={method}
        onChange={setMethod}
      />

      {method === 'cash' ? (
        <Card style={{ gap: space.md }}>
          <View style={{ alignItems: 'center' }}>
            <AppText variant="label">Cash received</AppText>
            <AppText style={{ fontSize: font.xxl, fontWeight: '800' }}>{money(tendered)}</AppText>
            {tendered > 0 ? (
              <AppText bold color={shortCash ? colors.danger : colors.success}>
                {shortCash ? `Short by ${money(due - tendered)}` : `Change due ${money(change)}`}
              </AppText>
            ) : (
              <AppText variant="caption">Tap a note or type the amount</AppText>
            )}
          </View>
          <View
            style={{
              flexDirection: 'row',
              gap: space.sm,
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <Chip
              label="Exact"
              selected={tendered === due}
              onPress={() => setDigits(String(due))}
            />
            {cashOptions(due).map((c) => (
              <Chip
                key={c}
                label={money(c)}
                selected={tendered === c}
                onPress={() => setDigits(String(c))}
              />
            ))}
          </View>
          <Keypad
            keySize={56}
            onDigit={(d) => setDigits((p) => (p.length < 8 ? (p + d).replace(/^0+/, '') : p))}
            onBackspace={() => setDigits((p) => p.slice(0, -1))}
            extraKey={{ label: 'C', onPress: () => setDigits('') }}
          />
        </Card>
      ) : null}

      {method === 'card' ? (
        <Card style={{ gap: space.md }}>
          <AppText variant="label">Simulated card terminal (no real payments)</AppText>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            {(['tap', 'chip', 'swipe'] as const).map((e) => (
              <Chip
                key={e}
                label={e[0]?.toUpperCase() + e.slice(1)}
                selected={entry === e}
                onPress={() => setEntry(e)}
              />
            ))}
          </View>
          <AppText variant="label">Test card</AppText>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            {TEST_CARDS.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                selected={cardId === c.id}
                onPress={() => setCardId(c.id)}
              />
            ))}
          </View>
          <AppText variant="caption">{testCard.hint}</AppText>
        </Card>
      ) : null}

      {method === 'other' ? (
        <Card>
          <TextField
            label="Reference (voucher, gift card…)"
            value={reference}
            onChangeText={setReference}
            placeholder="Optional"
            maxLength={40}
          />
        </Card>
      ) : null}

      <Button
        size="lg"
        variant="success"
        icon={method === 'cash' ? 'cash-outline' : 'checkmark-circle-outline'}
        title={method === 'card' ? `Charge card ${money(due)}` : `Complete ${money(due)}`}
        disabled={blockedByShift || shortCash || (amount <= 0 && balance > 0)}
        loading={pay.pending}
        onPress={charge}
      />
      <Button title="Back to order" variant="ghost" onPress={() => router.back()} />
    </View>
  );

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.md,
        flexDirection: isWide ? 'row' : 'column',
        alignItems: isWide ? 'flex-start' : 'stretch',
        maxWidth: 1000,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      {summary}
      {payment}
      <TerminalSheet
        visible={terminalOpen}
        total={due}
        formattedTotal={money(due)}
        card={testCard}
        entry={entry}
        onClose={() => setTerminalOpen(false)}
        onApproved={(card) => {
          setTerminalOpen(false);
          void submit(card);
        }}
      />
    </ScrollView>
  );
}
