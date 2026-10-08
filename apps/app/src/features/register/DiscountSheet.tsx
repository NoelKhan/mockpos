import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  CASHIER_MAX_DISCOUNT_PERCENT,
  can,
  parseMoney,
  type DiscountInput,
  type Role,
} from '@mockpos/core';
import { useFormat } from '../../hooks/queries';
import { AppText, Button, Chip, SegmentedControl, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';

interface Props {
  visible: boolean;
  current: DiscountInput | null;
  role: Role | undefined;
  onClose: () => void;
  onApply: (discount: DiscountInput | null) => void;
}

export function DiscountSheet({ visible, current, role, onClose, onApply }: Props) {
  const { money } = useFormat();
  const [type, setType] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!visible) return;
    setType(current?.type ?? 'percent');
    setValue(
      current
        ? current.type === 'percent'
          ? String(current.value)
          : (current.value / 100).toFixed(2)
        : '',
    );
    setReason(current?.reason ?? '');
  }, [visible, current]);

  const manager = can(role, 'discount.any');
  const parsed = type === 'percent' ? Number(value) : (parseMoney(value) ?? NaN);
  const valid =
    Number.isFinite(parsed) &&
    parsed > 0 &&
    (type !== 'percent' || parsed <= 100) &&
    (manager || (type === 'percent' && parsed <= CASHIER_MAX_DISCOUNT_PERCENT));
  const presets =
    type === 'percent' ? ['5', '10', '15', '20', '50', '100'] : ['1.00', '2.00', '5.00', '10.00'];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Discount"
      footer={
        <>
          <Button
            title="Apply discount"
            disabled={!valid}
            onPress={() =>
              onApply({
                type,
                value: type === 'percent' ? Math.round(parsed) : (parsed as number),
                reason: reason.trim(),
              })
            }
          />
          {current ? (
            <Button title="Remove discount" variant="ghost" onPress={() => onApply(null)} />
          ) : null}
        </>
      }
    >
      <SegmentedControl
        options={[
          { value: 'percent', label: 'Percent %' },
          { value: 'amount', label: 'Fixed amount' },
        ]}
        value={type}
        onChange={(t) => {
          setType(t);
          setValue('');
        }}
      />
      <TextField
        label={type === 'percent' ? 'Percent off' : 'Amount off'}
        value={value}
        onChangeText={setValue}
        keyboardType="decimal-pad"
        placeholder={type === 'percent' ? '10' : '2.00'}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {presets.map((p) => (
          <Chip
            key={p}
            label={type === 'percent' ? `${p}%` : money(parseMoney(p) ?? 0)}
            selected={value === p}
            onPress={() => setValue(p)}
          />
        ))}
      </View>
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="Staff drink, loyalty, service recovery…"
        maxLength={80}
      />
      {!manager ? (
        <AppText variant="caption" color={colors.warning}>
          Cashiers can give up to {CASHIER_MAX_DISCOUNT_PERCENT}% off. Larger or fixed-amount
          discounts need a manager.
        </AppText>
      ) : null}
    </Sheet>
  );
}

export function discountLabel(d: DiscountInput, money: (c: number) => string): string {
  return d.type === 'percent' ? `${d.value}% off` : `${money(d.value)} off`;
}
