import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { CardDetails, CardEntry } from '@mockpos/core';
import { runTerminal, type TerminalResult, type TestCard } from '../../services/terminal';
import { AppText, Button, Card } from '../../ui/components';
import { Keypad } from '../../ui/Keypad';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';

const STEP_MS = 550;

interface Props {
  visible: boolean;
  /** Amount charged to the card in cents, tip included. */
  total: number;
  formattedTotal: string;
  card: TestCard;
  entry: CardEntry;
  onApproved: (card: CardDetails) => void;
  onClose: () => void;
}

/** A pretend payment terminal: shows each step, asks for a PIN when needed and explains declines. */
export function TerminalSheet({
  visible,
  total,
  formattedTotal,
  card,
  entry,
  onApproved,
  onClose,
}: Props) {
  const [entryUsed, setEntryUsed] = useState<CardEntry>(entry);
  const [result, setResult] = useState<TerminalResult | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [pin, setPin] = useState('');
  const [attempts, setAttempts] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const start = useCallback(
    (nextEntry: CardEntry, enteredPin?: string, priorAttempts = 0) => {
      clearTimers();
      const r = runTerminal({
        amount: total,
        entry: nextEntry,
        card,
        pin: enteredPin,
        pinAttempts: priorAttempts,
      });
      setResult(r);
      setRevealed(0);
      r.steps.forEach((_, i) => {
        timers.current.push(setTimeout(() => setRevealed(i + 1), STEP_MS * (i + 1)));
      });
      if (r.status === 'approved') {
        timers.current.push(
          setTimeout(() => onApproved(r.card), STEP_MS * (r.steps.length + 1) + 700),
        );
      }
    },
    [total, card, onApproved],
  );

  useEffect(() => {
    if (!visible) {
      clearTimers();
      return;
    }
    setEntryUsed(entry);
    setPin('');
    setAttempts(0);
    start(entry);
    return clearTimers;
    // Restart only when the sheet opens for a new payment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const finished = result ? revealed >= result.steps.length : false;
  const asking = finished && result?.status === 'needs_pin';

  return (
    <Sheet visible={visible} onClose={onClose} title={`Card terminal · ${formattedTotal}`}>
      <Card style={{ backgroundColor: colors.primaryDark, gap: space.sm }}>
        <AppText variant="label" color={colors.primarySoft}>
          {card.brand} ****{card.last4} · {entryUsed.toUpperCase()}
        </AppText>
        {result?.steps.map((s, i) => {
          const done = i < revealed;
          const last = i === result.steps.length - 1;
          const failed = last && result.status === 'declined' && done;
          return (
            <View
              key={`${s.label}-${i}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                opacity: done ? 1 : 0.25,
              }}
            >
              <Ionicons
                name={failed ? 'close-circle' : done ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={failed ? '#FFB4AB' : colors.white}
              />
              <AppText color={colors.white} bold={last && done}>
                {s.label}
              </AppText>
            </View>
          );
        })}
      </Card>

      {asking ? (
        <View style={{ gap: space.md }}>
          <AppText align="center" bold>
            Customer: enter your PIN
          </AppText>
          <View style={{ flexDirection: 'row', gap: space.md, justifyContent: 'center' }}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 8,
                  borderWidth: 2,
                  borderColor: colors.primary,
                  backgroundColor: i < pin.length ? colors.primary : 'transparent',
                }}
              />
            ))}
          </View>
          <Keypad
            keySize={52}
            onDigit={(d) => setPin((p) => (p.length < 4 ? p + d : p))}
            onBackspace={() => setPin((p) => p.slice(0, -1))}
          />
          <Button
            title="Enter"
            disabled={pin.length !== 4}
            onPress={() => {
              start(entryUsed, pin, attempts);
              setPin('');
            }}
          />
          <AppText variant="caption" align="center">
            Training PIN for every test card: 1234
          </AppText>
        </View>
      ) : null}

      {finished && result?.status === 'approved' ? (
        <Card style={{ backgroundColor: colors.successSoft }}>
          <AppText bold color={colors.success}>
            Approved · Auth {result.card.authCode}
          </AppText>
          <AppText variant="caption">
            RRN {result.card.rrn} · Terminal {result.card.terminalId}
          </AppText>
        </Card>
      ) : null}

      {finished && result?.status === 'declined' ? (
        <View style={{ gap: space.md }}>
          <Card style={{ backgroundColor: colors.dangerSoft, gap: 4 }}>
            <AppText bold color={colors.danger}>
              {result.message} (code {result.code})
            </AppText>
            <AppText>{result.advice}</AppText>
          </Card>
          {result.retryable && result.code === '1A' ? (
            <Button
              title="Insert card instead"
              icon="card-outline"
              onPress={() => {
                setEntryUsed('chip');
                start('chip');
              }}
            />
          ) : null}
          {result.retryable && result.code === '55' ? (
            <Button
              title="Re-enter PIN"
              onPress={() => {
                setAttempts(result.pinAttempts ?? attempts + 1);
                start(entryUsed);
              }}
            />
          ) : null}
          {result.retryable && result.code === '91' ? (
            <Button
              title="Try again"
              icon="refresh"
              onPress={() => start(entryUsed, undefined, attempts)}
            />
          ) : null}
          <Button title="Cancel card payment" variant="secondary" onPress={onClose} />
        </View>
      ) : null}
    </Sheet>
  );
}
