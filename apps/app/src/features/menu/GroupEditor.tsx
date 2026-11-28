import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { newId, parseMoney, type ModifierGroup } from '@mockpos/core';
import { CATALOG_KEYS, usePosMutation } from '../../hooks/queries';
import { AppText, Button, Card, Chip, IconButton, TextField } from '../../ui/components';
import { useFeedback } from '../../ui/feedback';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';
import { ToggleRow } from '../../ui/ToggleRow';

interface DraftOption {
  key: string;
  id?: string;
  name: string;
  delta: string;
  isDefault: boolean;
  available: boolean;
  /** Blank = stock not tracked. */
  stock: string;
  par: string;
}

const toDelta = (s: string): number => {
  const cents = parseMoney(s) ?? 0;
  return s.trim().startsWith('-') ? -cents : cents;
};

const toCount = (v: string) => Math.min(100_000, Number.parseInt(v, 10) || 0);

interface Props {
  group: ModifierGroup | null | undefined;
  onClose: () => void;
}

export function GroupEditor({ group, onClose }: Props) {
  const { confirm } = useFeedback();
  const [name, setName] = useState('');
  const [selection, setSelection] = useState<'single' | 'multiple'>('single');
  const [required, setRequired] = useState(false);
  const [maxSelect, setMaxSelect] = useState('0');
  const [options, setOptions] = useState<DraftOption[]>([]);

  useEffect(() => {
    if (group === undefined) return;
    setName(group?.name ?? '');
    setSelection(group?.selection ?? 'single');
    setRequired(group?.required ?? false);
    setMaxSelect(String(group?.maxSelect ?? 0));
    setOptions(
      (group?.modifiers ?? []).map((m) => ({
        key: m.id,
        id: m.id,
        name: m.name,
        delta: (m.priceDelta / 100).toFixed(2),
        isDefault: m.isDefault,
        available: m.available,
        stock: m.stock === null || m.stock === undefined ? '' : String(m.stock),
        par: String(m.parLevel ?? 0),
      })),
    );
  }, [group]);

  const save = usePosMutation(
    (api, input: Parameters<typeof api.upsertModifierGroup>[0]) => api.upsertModifierGroup(input),
    { invalidate: CATALOG_KEYS, successMessage: 'Options saved', onSuccess: onClose },
  );
  const remove = usePosMutation((api, id: string) => api.deleteModifierGroup(id), {
    invalidate: CATALOG_KEYS,
    successMessage: 'Option group deleted',
  });

  const patch = (key: string, p: Partial<DraftOption>) =>
    setOptions((o) => o.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const setDefault = (key: string, on: boolean) =>
    setOptions((o) =>
      o.map((x) =>
        x.key === key
          ? { ...x, isDefault: on }
          : selection === 'single' && on
            ? { ...x, isDefault: false }
            : x,
      ),
    );

  const valid =
    name.trim().length > 0 && options.length > 0 && options.every((o) => o.name.trim().length > 0);

  const onDelete = async () => {
    if (!group) return;
    onClose();
    if (
      await confirm({
        title: `Delete ${group.name}?`,
        message: 'It will be removed from every item that uses it.',
        confirmLabel: 'Delete',
        destructive: true,
      })
    ) {
      await remove.run(group.id);
    }
  };

  return (
    <Sheet
      visible={group !== undefined}
      large
      onClose={onClose}
      title={group ? 'Edit option group' : 'New option group'}
      footer={
        <>
          <Button
            title="Save options"
            disabled={!valid}
            loading={save.pending}
            onPress={() =>
              void save.run({
                id: group?.id,
                name,
                selection,
                required,
                maxSelect: selection === 'multiple' ? Math.max(0, parseInt(maxSelect, 10) || 0) : 0,
                modifiers: options.map((o) => ({
                  id: o.id,
                  name: o.name,
                  priceDelta: toDelta(o.delta),
                  isDefault: o.isDefault,
                  available: o.available,
                  stock: o.stock.trim() === '' ? null : toCount(o.stock),
                  parLevel: toCount(o.par),
                })),
              })
            }
          />
          {group ? <Button title="Delete group" variant="ghost" onPress={onDelete} /> : null}
        </>
      }
    >
      <TextField
        label="Group name"
        value={name}
        onChangeText={setName}
        maxLength={40}
        placeholder="Milk"
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Customer can choose</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Chip
            label="One option"
            selected={selection === 'single'}
            onPress={() => setSelection('single')}
          />
          <Chip
            label="Several options"
            selected={selection === 'multiple'}
            onPress={() => setSelection('multiple')}
          />
        </View>
      </View>
      {selection === 'multiple' ? (
        <TextField
          label="Maximum choices (0 = unlimited)"
          value={maxSelect}
          onChangeText={setMaxSelect}
          keyboardType="number-pad"
        />
      ) : null}
      <ToggleRow
        label="Required"
        hint="Staff must pick an option before adding the item."
        value={required}
        onChange={setRequired}
      />

      <AppText variant="label">Options</AppText>
      {options.map((o) => (
        <Card key={o.key} style={{ gap: space.sm, padding: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 2 }}>
              <TextField
                label="Name"
                value={o.name}
                onChangeText={(v) => patch(o.key, { name: v })}
                maxLength={40}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Price +/-"
                value={o.delta}
                onChangeText={(v) => patch(o.key, { delta: v })}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <IconButton
              icon="trash-outline"
              label={`Remove ${o.name || 'option'}`}
              color={colors.danger}
              onPress={() => setOptions((all) => all.filter((x) => x.key !== o.key))}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Stock"
                value={o.stock}
                onChangeText={(v) => patch(o.key, { stock: v.replace(/\D/g, '') })}
                keyboardType="number-pad"
                placeholder="Not tracked"
                maxLength={6}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Par level"
                value={o.par}
                onChangeText={(v) => patch(o.key, { par: v.replace(/\D/g, '') })}
                keyboardType="number-pad"
                maxLength={6}
              />
            </View>
          </View>
          <ToggleRow
            label="Pre-selected by default"
            value={o.isDefault}
            onChange={(v) => setDefault(o.key, v)}
          />
          <ToggleRow
            label="Available"
            value={o.available}
            onChange={(v) => patch(o.key, { available: v })}
          />
        </Card>
      ))}
      <Button
        title="Add option"
        icon="add"
        variant="secondary"
        onPress={() =>
          setOptions((o) => [
            ...o,
            {
              key: newId('opt'),
              name: '',
              delta: '0.00',
              isDefault: false,
              available: true,
              stock: '',
              par: '0',
            },
          ])
        }
      />
    </Sheet>
  );
}
