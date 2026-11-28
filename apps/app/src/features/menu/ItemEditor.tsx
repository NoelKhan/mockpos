import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { parseMoney, type Catalog, type MenuItem } from '@mockpos/core';
import { CATALOG_KEYS, usePosMutation } from '../../hooks/queries';
import { AppText, Button, Chip, TextField } from '../../ui/components';
import { useFeedback } from '../../ui/feedback';
import { Sheet } from '../../ui/Sheet';
import { space } from '../../ui/theme';
import { ToggleRow } from '../../ui/ToggleRow';

interface Props {
  /** `undefined` closed, `null` creating, item = editing. */
  item: MenuItem | null | undefined;
  catalog: Catalog;
  onClose: () => void;
}

const toCount = (v: string) => Math.min(100_000, Number.parseInt(v, 10) || 0);

export function ItemEditor({ item, catalog, onClose }: Props) {
  const { confirm } = useFeedback();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('☕');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [station, setStation] = useState<'bar' | 'kitchen'>('bar');
  const [taxable, setTaxable] = useState(true);
  const [available, setAvailable] = useState(true);
  const [groups, setGroups] = useState<string[]>([]);
  const [track, setTrack] = useState(false);
  const [stock, setStock] = useState('0');
  const [par, setPar] = useState('0');
  const [stamp, setStamp] = useState(false);

  useEffect(() => {
    if (item === undefined) return;
    setName(item?.name ?? '');
    setIcon(item?.icon ?? '☕');
    setPrice(item ? (item.price / 100).toFixed(2) : '');
    setDescription(item?.description ?? '');
    setCategoryId(item?.categoryId ?? catalog.categories[0]?.id ?? '');
    setStation(item?.station ?? 'bar');
    setTaxable(item?.taxable ?? true);
    setAvailable(item?.available ?? true);
    setGroups(item?.modifierGroupIds ?? []);
    setTrack(item?.stock != null);
    setStock(String(item?.stock ?? 0));
    setPar(String(item?.parLevel ?? 0));
    setStamp(item?.loyaltyStamp ?? false);
  }, [item, catalog.categories]);

  const save = usePosMutation(
    (api, input: Parameters<typeof api.upsertItem>[0]) => api.upsertItem(input),
    { invalidate: CATALOG_KEYS, successMessage: 'Item saved', onSuccess: onClose },
  );
  const remove = usePosMutation((api, id: string) => api.deleteItem(id), {
    invalidate: CATALOG_KEYS,
    successMessage: 'Item deleted',
  });

  const cents = parseMoney(price);
  const valid = name.trim().length > 0 && cents !== null && !!categoryId;

  const toggleGroup = (id: string) =>
    setGroups((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));

  const onDelete = async () => {
    if (!item) return;
    onClose();
    if (
      await confirm({
        title: `Delete ${item.name}?`,
        message: 'Past orders keep their history. This cannot be undone.',
        confirmLabel: 'Delete',
        destructive: true,
      })
    ) {
      await remove.run(item.id);
    }
  };

  return (
    <Sheet
      visible={item !== undefined}
      large
      onClose={onClose}
      title={item ? 'Edit item' : 'New item'}
      footer={
        <>
          <Button
            title="Save item"
            disabled={!valid}
            loading={save.pending}
            onPress={() =>
              void save.run({
                id: item?.id,
                name,
                icon,
                price: cents ?? 0,
                description,
                categoryId,
                station,
                taxable,
                available,
                modifierGroupIds: groups,
                // Explicit values: the engine keeps stored stock only when these keys are omitted.
                stock: track ? toCount(stock) : null,
                parLevel: track ? toCount(par) : 0,
                loyaltyStamp: stamp,
              })
            }
          />
          {item ? <Button title="Delete item" variant="ghost" onPress={onDelete} /> : null}
        </>
      }
    >
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ width: 80 }}>
          <TextField label="Icon" value={icon} onChangeText={setIcon} maxLength={4} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder="Flat White"
          />
        </View>
      </View>
      <TextField
        label="Base price"
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        placeholder="5.00"
        hint="Price of the default size before options."
      />
      <TextField
        label="Description"
        value={description}
        onChangeText={setDescription}
        maxLength={200}
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Category</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {catalog.categories.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              tone={c.color}
              selected={categoryId === c.id}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Prepared at</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Chip label="Bar" selected={station === 'bar'} onPress={() => setStation('bar')} />
          <Chip
            label="Kitchen"
            selected={station === 'kitchen'}
            onPress={() => setStation('kitchen')}
          />
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Option groups</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {catalog.modifierGroups.map((g) => (
            <Chip
              key={g.id}
              label={`${g.name}${g.required ? ' *' : ''}`}
              selected={groups.includes(g.id)}
              onPress={() => toggleGroup(g.id)}
            />
          ))}
        </View>
        <AppText variant="caption">* required choice when ordering</AppText>
      </View>
      <ToggleRow label="Taxable" value={taxable} onChange={setTaxable} />
      <ToggleRow
        label="Earns a loyalty stamp"
        hint="Counts towards a customer's free drink."
        value={stamp}
        onChange={setStamp}
      />
      <ToggleRow
        label="Track stock"
        hint="Sales reduce the count and the item sells out at zero."
        value={track}
        onChange={setTrack}
      />
      {track ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <TextField
              label="On hand"
              value={stock}
              onChangeText={(v) => setStock(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={6}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Par level"
              value={par}
              onChangeText={(v) => setPar(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={6}
              hint="Reorder up to this."
            />
          </View>
        </View>
      ) : null}
      <ToggleRow
        label="Available"
        hint="Turn off to mark as sold out (86'd)."
        value={available}
        onChange={setAvailable}
      />
    </Sheet>
  );
}
