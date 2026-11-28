import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Catalog, MenuItem } from '@mockpos/core';
import { useFormat } from '../../hooks/queries';
import { AppText, Chip, EmptyState, TextField } from '../../ui/components';
import { colors, font, radius, space, onThemeChange } from '../../ui/theme';

interface Props {
  catalog: Catalog;
  columns: number;
  onPick: (item: MenuItem) => void;
  /** Extra bottom padding so floating bars don't cover the last row. */
  bottomInset?: number;
}

export function ItemGrid({ catalog, columns, onPick, bottomInset = 0 }: Props) {
  const { money } = useFormat();
  const [categoryId, setCategoryId] = useState<string | 'all'>('all');
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.items.filter(
      (i) =>
        (categoryId === 'all' || i.categoryId === categoryId) &&
        (!q || i.name.toLowerCase().includes(q)),
    );
  }, [catalog.items, categoryId, query]);

  const colorOf = (id: string) =>
    catalog.categories.find((c) => c.id === id)?.color ?? colors.primary;

  // Pad the last row with blanks so a lone tile doesn't stretch across the grid.
  const padded: (MenuItem | null)[] = [...items];
  while (columns > 1 && padded.length % columns !== 0) padded.push(null);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.md, gap: space.sm }}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Search menu"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          <Chip label="All" selected={categoryId === 'all'} onPress={() => setCategoryId('all')} />
          {catalog.categories.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              selected={categoryId === c.id}
              tone={c.color}
              onPress={() => setCategoryId(c.id)}
            />
          ))}
        </ScrollView>
      </View>
      <FlatList
        key={columns}
        data={padded}
        numColumns={columns}
        keyExtractor={(i, index) => i?.id ?? `pad-${index}`}
        contentContainerStyle={{
          padding: space.md,
          paddingBottom: space.md + bottomInset,
          gap: space.sm,
        }}
        columnWrapperStyle={columns > 1 ? { gap: space.sm } : undefined}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState icon="search" title="No items" message="Try another category or search." />
        }
        renderItem={({ item }) =>
          !item ? (
            <View style={{ flex: 1 }} />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name} ${money(item.price)}${item.available ? '' : ' sold out'}`}
              disabled={!item.available}
              onPress={() => onPick(item)}
              style={({ pressed }) => [
                styles.tile,
                { borderTopColor: colorOf(item.categoryId) },
                !item.available && { opacity: 0.45 },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={styles.icon}>{item.icon}</Text>
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              <AppText variant="caption">{item.available ? money(item.price) : 'Sold out'}</AppText>
            </Pressable>
          )
        }
      />
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    tile: {
      flex: 1,
      minHeight: 112,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderTopWidth: 5,
      padding: space.md,
      justifyContent: 'space-between',
    },
    icon: { fontSize: 26 },
    name: { fontSize: font.md, fontWeight: '700', color: colors.text },
  });

let styles = makeStyles();
onThemeChange(() => {
  styles = makeStyles();
});
