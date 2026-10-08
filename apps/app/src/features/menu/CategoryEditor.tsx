import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { type Category } from '@mockpos/core';
import { CATALOG_KEYS, usePosMutation } from '../../hooks/queries';
import { AppText, Button, TextField } from '../../ui/components';
import { useFeedback } from '../../ui/feedback';
import { Sheet } from '../../ui/Sheet';
import { colors, space } from '../../ui/theme';

const PALETTE = [
  '#7B4B2A',
  '#2F6F8F',
  '#4F7F52',
  '#C98A2B',
  '#B5483A',
  '#6B4E9B',
  '#C2577A',
  '#3F4A55',
];

interface Props {
  category: Category | null | undefined;
  onClose: () => void;
}

export function CategoryEditor({ category, onClose }: Props) {
  const { confirm } = useFeedback();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0] as string);

  useEffect(() => {
    if (category === undefined) return;
    setName(category?.name ?? '');
    setColor(category?.color ?? (PALETTE[0] as string));
  }, [category]);

  const save = usePosMutation(
    (api, input: Parameters<typeof api.upsertCategory>[0]) => api.upsertCategory(input),
    { invalidate: CATALOG_KEYS, successMessage: 'Category saved', onSuccess: onClose },
  );
  const remove = usePosMutation((api, id: string) => api.deleteCategory(id), {
    invalidate: CATALOG_KEYS,
    successMessage: 'Category deleted',
  });

  const onDelete = async () => {
    if (!category) return;
    onClose();
    if (
      await confirm({
        title: `Delete ${category.name}?`,
        message: 'Only empty categories can be deleted.',
        confirmLabel: 'Delete',
        destructive: true,
      })
    ) {
      await remove.run(category.id);
    }
  };

  return (
    <Sheet
      visible={category !== undefined}
      onClose={onClose}
      title={category ? 'Edit category' : 'New category'}
      footer={
        <>
          <Button
            title="Save category"
            disabled={!name.trim()}
            loading={save.pending}
            onPress={() => void save.run({ id: category?.id, name, color })}
          />
          {category ? <Button title="Delete category" variant="ghost" onPress={onDelete} /> : null}
        </>
      }
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        maxLength={40}
        placeholder="Coffee"
      />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Colour</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {PALETTE.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${c}`}
              accessibilityState={{ selected: color === c }}
              onPress={() => setColor(c)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: c,
                borderWidth: 3,
                borderColor: color === c ? colors.text : 'transparent',
              }}
            />
          ))}
        </View>
      </View>
    </Sheet>
  );
}
