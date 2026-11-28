import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { newId, type Category, type HappyHour } from '@mockpos/core';
import { AppText, Button, Chip, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { space } from '../../ui/theme';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface Props {
  /** `undefined` closed, `null` creating, rule = editing. */
  rule: HappyHour | null | undefined;
  categories: Category[];
  onClose: () => void;
  onSave: (rule: HappyHour) => void;
  onDelete: (id: string) => void;
}

export function HappyHourSheet({ rule, categories, onClose, onSave, onDelete }: Props) {
  const [name, setName] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [start, setStart] = useState('15:00');
  const [end, setEnd] = useState('17:00');
  const [percent, setPercent] = useState('20');
  const [cats, setCats] = useState<string[]>([]);

  useEffect(() => {
    if (rule === undefined) return;
    setName(rule?.name ?? '');
    setDays(rule?.days ?? [1, 2, 3, 4, 5]);
    setStart(rule?.start ?? '15:00');
    setEnd(rule?.end ?? '17:00');
    setPercent(String(rule?.percent ?? 20));
    setCats(rule?.categoryIds ?? []);
  }, [rule]);

  const pct = Number.parseInt(percent, 10);
  const valid =
    name.trim().length > 0 &&
    days.length > 0 &&
    TIME.test(start) &&
    TIME.test(end) &&
    start !== end &&
    pct >= 1 &&
    pct <= 100;
  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  return (
    <Sheet
      visible={rule !== undefined}
      onClose={onClose}
      title={rule ? 'Edit happy hour' : 'New happy hour'}
      footer={
        <>
          <Button
            title="Save happy hour"
            disabled={!valid}
            onPress={() =>
              onSave({
                id: rule?.id ?? newId('hh'),
                name: name.trim(),
                days: [...days].sort(),
                start,
                end,
                percent: pct,
                categoryIds: cats,
              })
            }
          />
          {rule ? (
            <Button title="Delete" variant="ghost" onPress={() => onDelete(rule.id)} />
          ) : null}
        </>
      }
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        maxLength={40}
        placeholder="Early bird"
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Days</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {DAYS.map((d, i) => (
            <Chip
              key={d}
              label={d}
              selected={days.includes(i)}
              onPress={() => setDays((x) => toggle(x, i))}
            />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <TextField
            label="From (24h)"
            value={start}
            onChangeText={setStart}
            placeholder="15:00"
            maxLength={5}
            error={start && !TIME.test(start) ? 'Use HH:MM' : undefined}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Until (24h)"
            value={end}
            onChangeText={setEnd}
            placeholder="17:00"
            maxLength={5}
            error={end && !TIME.test(end) ? 'Use HH:MM' : undefined}
          />
        </View>
      </View>
      <AppText variant="caption">An end time before the start runs past midnight.</AppText>
      <TextField
        label="Percent off"
        value={percent}
        onChangeText={(v) => setPercent(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={3}
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Applies to</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Chip label="Everything" selected={cats.length === 0} onPress={() => setCats([])} />
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              tone={c.color}
              selected={cats.includes(c.id)}
              onPress={() => setCats((x) => toggle(x, c.id))}
            />
          ))}
        </View>
      </View>
    </Sheet>
  );
}
