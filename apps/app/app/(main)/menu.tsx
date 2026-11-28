import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { can, type Catalog, type Category, type MenuItem, type ModifierGroup } from '@mockpos/core';
import { CATALOG_KEYS, useCatalog, useFormat, usePosMutation } from '../../src/hooks/queries';
import { CategoryEditor } from '../../src/features/menu/CategoryEditor';
import { GroupEditor } from '../../src/features/menu/GroupEditor';
import { ItemEditor } from '../../src/features/menu/ItemEditor';
import { usePos } from '../../src/services/pos';
import { AppText, Badge, Button, Card, SegmentedControl } from '../../src/ui/components';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { colors, space } from '../../src/ui/theme';

type Tab = 'items' | 'categories' | 'options';

export default function MenuScreen() {
  const { session } = usePos();
  const canEdit = can(session?.staff.role, 'menu.edit');
  const { money } = useFormat();
  const query = useCatalog();
  const [tab, setTab] = useState<Tab>('items');
  const [item, setItem] = useState<MenuItem | null | undefined>(undefined);
  const [category, setCategory] = useState<Category | null | undefined>(undefined);
  const [group, setGroup] = useState<ModifierGroup | null | undefined>(undefined);

  const toggle = usePosMutation(
    (api, a: { id: string; available: boolean }) => api.setItemAvailability(a.id, a.available),
    {
      invalidate: CATALOG_KEYS,
      offline: {
        op: (a) => ({ type: 'availability', itemId: a.id, available: a.available }),
        optimistic: (qc, a) =>
          qc.setQueryData<Catalog>(['catalog'], (old) =>
            old
              ? {
                  ...old,
                  items: old.items.map((i) =>
                    i.id === a.id ? { ...i, available: a.available } : i,
                  ),
                }
              : old,
          ),
      },
    },
  );

  return (
    <QueryBoundary query={query}>
      {(catalog) => (
        <View style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{
              padding: space.md,
              gap: space.md,
              maxWidth: 720,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            {canEdit ? (
              <SegmentedControl<Tab>
                options={[
                  { value: 'items', label: 'Items' },
                  { value: 'categories', label: 'Categories' },
                  { value: 'options', label: 'Options' },
                ]}
                value={tab}
                onChange={setTab}
              />
            ) : (
              <AppText variant="caption">
                Flip the switch to mark an item sold out (86&apos;d) or back in stock.
              </AppText>
            )}

            {tab === 'items' ? (
              <>
                {canEdit ? (
                  <Button title="Add item" icon="add" onPress={() => setItem(null)} />
                ) : null}
                {catalog.categories.map((c) => {
                  const items = catalog.items.filter((i) => i.categoryId === c.id);
                  if (items.length === 0) return null;
                  return (
                    <View key={c.id} style={{ gap: space.sm }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                        <View
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 5,
                            backgroundColor: c.color,
                          }}
                        />
                        <AppText variant="label">{c.name}</AppText>
                      </View>
                      {items.map((i) => (
                        <Card
                          key={i.id}
                          onPress={canEdit ? () => setItem(i) : undefined}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: space.md,
                            paddingVertical: space.md,
                          }}
                        >
                          <AppText style={{ fontSize: 24 }}>{i.icon}</AppText>
                          <View style={{ flex: 1 }}>
                            <AppText bold>{i.name}</AppText>
                            <AppText variant="caption">
                              {money(i.price)} · {i.station}
                              {i.taxable ? '' : ' · no tax'}
                            </AppText>
                          </View>
                          {!i.available ? <Badge label="Sold out" tone="danger" /> : null}
                          {i.available && i.stock !== null ? (
                            <Badge
                              label={`${i.stock} left`}
                              tone={
                                i.stock <= Math.max(1, Math.ceil(i.parLevel * 0.25))
                                  ? 'warning'
                                  : 'neutral'
                              }
                            />
                          ) : null}
                          <Switch
                            accessibilityLabel={`${i.name} available`}
                            value={i.available}
                            onValueChange={(available) => void toggle.run({ id: i.id, available })}
                            trackColor={{ true: colors.success, false: colors.border }}
                            thumbColor={colors.white}
                          />
                        </Card>
                      ))}
                    </View>
                  );
                })}
              </>
            ) : null}

            {tab === 'categories' && canEdit ? (
              <>
                <Button title="Add category" icon="add" onPress={() => setCategory(null)} />
                {catalog.categories.map((c) => (
                  <Card
                    key={c.id}
                    onPress={() => setCategory(c)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
                  >
                    <View
                      style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c.color }}
                    />
                    <AppText bold style={{ flex: 1 }}>
                      {c.name}
                    </AppText>
                    <AppText variant="caption">
                      {catalog.items.filter((i) => i.categoryId === c.id).length} items
                    </AppText>
                  </Card>
                ))}
              </>
            ) : null}

            {tab === 'options' && canEdit ? (
              <>
                <Button title="Add option group" icon="add" onPress={() => setGroup(null)} />
                {catalog.modifierGroups.map((g) => (
                  <Card key={g.id} onPress={() => setGroup(g)} style={{ gap: 2 }}>
                    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                      <AppText bold>{g.name}</AppText>
                      {g.required ? <Badge label="Required" tone="warning" /> : null}
                    </View>
                    <AppText variant="caption" numberOfLines={2}>
                      {g.modifiers.map((m) => m.name).join(', ')}
                    </AppText>
                    <AppText variant="caption">
                      Used by{' '}
                      {catalog.items.filter((i) => i.modifierGroupIds.includes(g.id)).length} items
                    </AppText>
                  </Card>
                ))}
              </>
            ) : null}
          </ScrollView>
          <ItemEditor item={item} catalog={catalog} onClose={() => setItem(undefined)} />
          <CategoryEditor category={category} onClose={() => setCategory(undefined)} />
          <GroupEditor group={group} onClose={() => setGroup(undefined)} />
        </View>
      )}
    </QueryBoundary>
  );
}
