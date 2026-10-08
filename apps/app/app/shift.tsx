import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { expectedCash, formatDateTime, parseMoney, type Shift } from '@mockpos/core';
import { useFormat, usePosMutation, useShift, useShiftHistory } from '../src/hooks/queries';
import { AppText, Badge, Button, Card, Divider, Row, TextField } from '../src/ui/components';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { colors, space } from '../src/ui/theme';

const SHIFT_KEYS = [['shift'], ['shifts']];

export default function ShiftScreen() {
  const current = useShift();
  const history = useShiftHistory();
  const { money, locale, timezone } = useFormat();
  // Held here because closing makes the "current shift" query empty and unmounts the close form.
  const [justClosed, setJustClosed] = useState<Shift | null>(null);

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
      {justClosed ? (
        <ClosedSummary shift={justClosed} onDone={() => setJustClosed(null)} />
      ) : (
        <QueryBoundary query={current}>
          {(shift) =>
            shift ? <CloseShift shift={shift} onClosed={setJustClosed} /> : <OpenShift />
          }
        </QueryBoundary>
      )}

      <AppText variant="label">Recent shifts</AppText>
      {history.data
        ?.filter((s) => s.closedAt)
        .map((s) => (
          <Card key={s.id} style={{ gap: 2 }}>
            <Row
              left={<AppText bold>{formatDateTime(s.openedAt, locale, timezone)}</AppText>}
              right={
                <Badge
                  label={
                    s.variance === 0
                      ? 'Balanced'
                      : `${(s.variance ?? 0) > 0 ? 'Over' : 'Short'} ${money(Math.abs(s.variance ?? 0))}`
                  }
                  tone={s.variance === 0 ? 'success' : 'danger'}
                />
              }
            />
            <AppText variant="caption">
              Opened by {s.openedByName} · expected {money(s.expectedCash ?? 0)} · counted{' '}
              {money(s.countedCash ?? 0)}
            </AppText>
            {s.note ? <AppText variant="caption">Note: {s.note}</AppText> : null}
          </Card>
        ))}
    </ScrollView>
  );
}

function OpenShift() {
  const [float, setFloat] = useState('100.00');
  const open = usePosMutation((api, cents: number) => api.openShift(cents), {
    invalidate: SHIFT_KEYS,
    successMessage: 'Shift opened',
  });
  const cents = parseMoney(float);
  return (
    <Card style={{ gap: space.md }}>
      <AppText variant="heading">Open the till</AppText>
      <AppText variant="caption">
        Count the cash in the drawer and enter it as the opening float. Payments can only be taken
        while a shift is open.
      </AppText>
      <TextField
        label="Opening float"
        value={float}
        onChangeText={setFloat}
        keyboardType="decimal-pad"
      />
      <Button
        title="Open shift"
        size="lg"
        disabled={cents === null}
        loading={open.pending}
        onPress={() => cents !== null && void open.run(cents)}
      />
    </Card>
  );
}

function CloseShift({ shift, onClosed }: { shift: Shift; onClosed: (shift: Shift) => void }) {
  const { money, locale, timezone } = useFormat();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const close = usePosMutation(
    (api, a: { cents: number; note: string }) => api.closeShift(a.cents, a.note),
    { invalidate: SHIFT_KEYS },
  );

  const expected = expectedCash(shift);
  const cents = parseMoney(counted);
  const variance = cents === null ? null : cents - expected;

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: 2 }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <AppText variant="heading">Shift in progress</AppText>
          <Badge label="Open" tone="success" />
        </View>
        <AppText variant="caption">
          Opened by {shift.openedByName} · {formatDateTime(shift.openedAt, locale, timezone)}
        </AppText>
        <Divider />
        <Row left="Opening float" right={money(shift.openingFloat)} />
        <Row left="Cash sales" right={money(shift.cashSales)} />
        <Row left="Cash tips" right={money(shift.cashTips)} />
        <Row left="Cash refunds" right={`-${money(shift.cashRefunds)}`} />
        <Row left="Expected in drawer" right={money(expected)} bold />
        <Divider />
        <Row
          left={`Card / other sales (${shift.paymentCount} payments total)`}
          right={money(shift.cardSales)}
          muted
        />
      </Card>

      <Card style={{ gap: space.md }}>
        <AppText variant="heading">Close the till</AppText>
        <AppText variant="caption">
          Count the drawer without looking at the expected figure, then enter it. Variance is
          recorded for the manager.
        </AppText>
        <TextField
          label="Counted cash"
          value={counted}
          onChangeText={setCounted}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        {variance !== null ? (
          <AppText bold color={variance === 0 ? colors.success : colors.danger}>
            {variance === 0
              ? 'Drawer balances'
              : `${variance > 0 ? 'Over' : 'Short'} by ${money(Math.abs(variance))}`}
          </AppText>
        ) : null}
        <TextField
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          maxLength={200}
          placeholder="Explain any variance"
        />
        <Button
          title="Close shift"
          variant="danger"
          disabled={cents === null}
          loading={close.pending}
          onPress={async () => {
            if (cents === null) return;
            const closed = await close.run({ cents, note });
            if (closed) onClosed(closed);
          }}
        />
      </Card>
    </View>
  );
}

function ClosedSummary({ shift, onDone }: { shift: Shift; onDone: () => void }) {
  const { money } = useFormat();
  const v = shift.variance ?? 0;
  return (
    <Card style={{ gap: space.sm, alignItems: 'center' }}>
      <AppText variant="heading">Shift closed</AppText>
      <AppText variant="title" color={v === 0 ? colors.success : colors.danger}>
        {v === 0 ? 'Balanced' : `${v > 0 ? 'Over' : 'Short'} ${money(Math.abs(v))}`}
      </AppText>
      <AppText variant="caption">
        Expected {money(shift.expectedCash ?? 0)} · counted {money(shift.countedCash ?? 0)}
      </AppText>
      <Button title="Start a new shift" variant="secondary" onPress={onDone} />
    </Card>
  );
}
