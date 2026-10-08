import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { type Catalog, type MenuItem, type ModifierGroup } from '@mockpos/core';
import { useFormat } from '../../hooks/queries';
import { AppText, Badge, Button, Chip, Stepper, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';

export interface LineSelection {
  modifierIds: string[];
  quantity: number;
  note: string;
}

interface Props {
  item: MenuItem | null;
  catalog: Catalog;
  initial?: LineSelection;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (selection: LineSelection) => void;
}

function defaultsFor(groups: ModifierGroup[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const g of groups) {
    out[g.id] = g.modifiers.filter((m) => m.isDefault && m.available).map((m) => m.id);
  }
  return out;
}

export function ItemModal({ item, catalog, initial, submitLabel, onClose, onSubmit }: Props) {
  const { money } = useFormat();
  const groups = useMemo(
    () =>
      item
        ? item.modifierGroupIds
            .map((id) => catalog.modifierGroups.find((g) => g.id === id))
            .filter((g): g is ModifierGroup => !!g)
        : [],
    [item, catalog.modifierGroups],
  );
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!item) return;
    if (initial) {
      const byGroup: Record<string, string[]> = {};
      for (const g of groups)
        byGroup[g.id] = g.modifiers
          .filter((m) => initial.modifierIds.includes(m.id))
          .map((m) => m.id);
      setPicked(byGroup);
      setQuantity(initial.quantity);
      setNote(initial.note);
    } else {
      setPicked(defaultsFor(groups));
      setQuantity(1);
      setNote('');
    }
  }, [item, initial, groups]);

  if (!item) return null;

  const selectedIds = Object.values(picked).flat();
  const delta = groups
    .flatMap((g) => g.modifiers)
    .filter((m) => selectedIds.includes(m.id))
    .reduce((s, m) => s + m.priceDelta, 0);
  const unit = Math.max(0, item.price + delta);
  const missing = groups.filter((g) => g.required && (picked[g.id]?.length ?? 0) === 0);

  const toggle = (g: ModifierGroup, id: string) =>
    setPicked((prev) => {
      const current = prev[g.id] ?? [];
      if (g.selection === 'single') {
        // Optional single groups can be un-picked by tapping again; required ones always keep a value.
        return { ...prev, [g.id]: current.includes(id) ? (g.required ? current : []) : [id] };
      }
      if (current.includes(id)) return { ...prev, [g.id]: current.filter((x) => x !== id) };
      if (g.maxSelect > 0 && current.length >= g.maxSelect) return prev;
      return { ...prev, [g.id]: [...current, id] };
    });

  return (
    <Sheet
      visible
      large
      onClose={onClose}
      title={`${item.icon} ${item.name}`}
      footer={
        <>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Stepper value={quantity} onChange={setQuantity} />
            <AppText variant="title">{money(unit * quantity)}</AppText>
          </View>
          <Button
            size="lg"
            title={missing.length ? `Choose ${missing[0]?.name}` : (submitLabel ?? 'Add to order')}
            disabled={missing.length > 0}
            onPress={() => onSubmit({ modifierIds: selectedIds, quantity, note: note.trim() })}
          />
        </>
      }
    >
      {item.description ? <AppText variant="caption">{item.description}</AppText> : null}
      {groups.map((g) => (
        <View key={g.id} style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <AppText variant="label">{g.name}</AppText>
            {g.required ? <Badge label="Required" tone="warning" /> : null}
            {g.selection === 'multiple' && g.maxSelect > 0 ? (
              <AppText variant="caption">up to {g.maxSelect}</AppText>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {g.modifiers.map((m) => (
              <Chip
                key={m.id}
                label={`${m.name}${m.priceDelta ? ` ${m.priceDelta > 0 ? '+' : '-'}${money(Math.abs(m.priceDelta))}` : ''}${m.available ? '' : ' (out)'}`}
                selected={(picked[g.id] ?? []).includes(m.id)}
                disabled={!m.available}
                onPress={() => toggle(g, m.id)}
              />
            ))}
          </View>
        </View>
      ))}
      <TextField
        label="Note for the barista / kitchen"
        value={note}
        onChangeText={setNote}
        placeholder="e.g. extra hot, no lid"
        maxLength={120}
      />
      {groups.length === 0 ? (
        <AppText variant="caption" color={colors.textMuted}>
          No options for this item.
        </AppText>
      ) : null}
    </Sheet>
  );
}
