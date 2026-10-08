import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { PublicStaff, Role } from '@mockpos/core';
import { usePosMutation, useStaff } from '../src/hooks/queries';
import { AppText, Badge, Button, Card, Chip, TextField } from '../src/ui/components';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { Sheet } from '../src/ui/Sheet';
import { space } from '../src/ui/theme';
import { ToggleRow } from '../src/ui/ToggleRow';

const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: 'cashier', label: 'Cashier', hint: 'Rings up sales, takes payments, runs the till' },
  { value: 'barista', label: 'Barista', hint: 'Bar queue and sold-out toggles only' },
  { value: 'manager', label: 'Manager', hint: 'Everything: menu, refunds, reports, staff' },
];

export default function StaffScreen() {
  const query = useStaff();
  const [editing, setEditing] = useState<PublicStaff | null | undefined>(undefined);
  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.sm,
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <Button title="Add staff member" icon="person-add-outline" onPress={() => setEditing(null)} />
      <QueryBoundary query={query}>
        {(staff) =>
          staff.map((s) => (
            <Card
              key={s.id}
              onPress={() => setEditing(s)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
            >
              <AppText bold style={{ flex: 1 }}>
                {s.name}
              </AppText>
              <Badge label={s.role} tone={s.role === 'manager' ? 'info' : 'neutral'} />
              {!s.active ? <Badge label="Inactive" tone="danger" /> : null}
            </Card>
          ))
        }
      </QueryBoundary>
      <StaffEditor staff={editing} onClose={() => setEditing(undefined)} />
    </ScrollView>
  );
}

function StaffEditor({
  staff,
  onClose,
}: {
  staff: PublicStaff | null | undefined;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('cashier');
  const [pin, setPin] = useState('');
  const [active, setActive] = useState(true);

  useEffect(() => {
    if (staff === undefined) return;
    setName(staff?.name ?? '');
    setRole(staff?.role ?? 'cashier');
    setPin('');
    setActive(staff?.active ?? true);
  }, [staff]);

  const save = usePosMutation(
    (api, input: Parameters<typeof api.upsertStaff>[0]) => api.upsertStaff(input),
    { invalidate: [['staff']], successMessage: 'Staff saved', onSuccess: onClose },
  );
  const pinOk = pin === '' ? staff !== null : /^\d{4,8}$/.test(pin);

  return (
    <Sheet
      visible={staff !== undefined}
      onClose={onClose}
      title={staff ? `Edit ${staff.name}` : 'New staff member'}
      footer={
        <Button
          title="Save"
          disabled={!name.trim() || !pinOk}
          loading={save.pending}
          onPress={() =>
            void save.run({ id: staff?.id, name, role, active, pin: pin || undefined })
          }
        />
      }
    >
      <TextField label="Name" value={name} onChangeText={setName} maxLength={40} />
      <View style={{ gap: space.sm }}>
        <AppText variant="label">Role</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          {ROLES.map((r) => (
            <Chip
              key={r.value}
              label={r.label}
              selected={role === r.value}
              onPress={() => setRole(r.value)}
            />
          ))}
        </View>
        <AppText variant="caption">{ROLES.find((r) => r.value === role)?.hint}</AppText>
      </View>
      <TextField
        label={staff ? 'New PIN (leave blank to keep)' : 'PIN (4-8 digits)'}
        value={pin}
        onChangeText={(v) => setPin(v.replace(/\D/g, ''))}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={8}
      />
      {staff ? (
        <ToggleRow
          label="Active"
          hint="Inactive staff cannot sign in."
          value={active}
          onChange={setActive}
        />
      ) : null}
    </Sheet>
  );
}
