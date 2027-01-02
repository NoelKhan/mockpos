import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { can } from '@mockpos/core';
import { ENV, ENV_LABEL } from '../../src/config/env';
import { ORDER_KEYS, usePosMutation, useShift } from '../../src/hooks/queries';
import { buildRush } from '../../src/features/practice/rush';
import { usePos } from '../../src/services/pos';
import { AppText, Badge, Button, Card, Chip, Divider, Row } from '../../src/ui/components';
import type { IconName } from '../../src/ui/components';
import { useFeedback } from '../../src/ui/feedback';
import { colors, getThemeMode, space } from '../../src/ui/theme';
import { setThemeMode } from '../../src/ui/themeStorage';

function NavCard({
  icon,
  title,
  subtitle,
  onPress,
  right,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  right?: string;
}) {
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Ionicons name={icon} size={24} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText bold>{title}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      {right ? <Badge label={right} tone="success" /> : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Card>
  );
}

export default function MoreScreen() {
  const router = useRouter();
  const { session, connection, logout, resetDemo } = usePos();
  const { confirm, toast, toastError } = useFeedback();
  const shift = useShift();
  const role = session?.staff.role;

  const rush = usePosMutation(
    async (api, count: number) => {
      const [catalog, settings] = await Promise.all([api.getCatalog(), api.getSettings()]);
      const tables = settings.tables.map((t) => t.label);
      const orders = buildRush(catalog, count, Math.random, tables);
      const saved = [];
      for (const order of orders) saved.push(await api.saveOrder(order));
      return saved;
    },
    {
      invalidate: ORDER_KEYS,
      onSuccess: (saved) => toast(`${saved.length} practice orders sent to the Bar tab`, 'success'),
    },
  );

  const onReset = async () => {
    if (
      !(await confirm({
        title: 'Reset demo data?',
        message:
          'Deletes all orders, shifts, menu changes and staff, then restores the sample cafe.',
        confirmLabel: 'Reset',
        destructive: true,
      }))
    )
      return;
    try {
      await resetDemo();
      toast('Demo data restored. Sign in again.', 'success');
    } catch (err) {
      toastError(err);
    }
  };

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
      <Card style={{ gap: 2 }}>
        <AppText variant="label">Signed in</AppText>
        <AppText variant="heading">{session?.staff.name}</AppText>
        <AppText variant="caption">{role}</AppText>
      </Card>

      {can(role, 'shift.manage') ? (
        <NavCard
          icon="cash-outline"
          title="Cash drawer & shift"
          subtitle="Open, count and close the till"
          right={shift.data ? 'Open' : undefined}
          onPress={() => router.push('/shift')}
        />
      ) : null}
      {can(role, 'sale') ? (
        <NavCard
          icon="heart-outline"
          title="Customers & loyalty"
          subtitle="Regulars, stamps and business tax IDs"
          onPress={() => router.push('/customers')}
        />
      ) : null}
      {can(role, 'inventory.manage') ? (
        <NavCard
          icon="cube-outline"
          title="Inventory"
          subtitle="Stock levels, deliveries, waste and reorder list"
          onPress={() => router.push('/inventory')}
        />
      ) : null}
      {can(role, 'staff.manage') ? (
        <NavCard
          icon="people-outline"
          title="Staff & PINs"
          subtitle="Add staff and manage roles"
          onPress={() => router.push('/staff')}
        />
      ) : null}
      {can(role, 'settings.edit') ? (
        <NavCard
          icon="business-outline"
          title="Business settings"
          subtitle="Name, tax, tips, invoice details"
          onPress={() => router.push('/settings')}
        />
      ) : null}
      <NavCard
        icon="school-outline"
        title="Training"
        subtitle="Scenarios with scoring, plus practice rush"
        onPress={() => router.push('/training')}
      />
      <NavCard
        icon="tv-outline"
        title="Customer display"
        subtitle="Order status screen for a second device"
        onPress={() => router.push('/display')}
      />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Ionicons name="contrast-outline" size={24} color={colors.primary} />
        <AppText bold style={{ flex: 1 }}>
          Appearance
        </AppText>
        <Chip
          label="Light"
          selected={getThemeMode() === 'light'}
          onPress={() => void setThemeMode('light')}
        />
        <Chip
          label="Dark"
          selected={getThemeMode() === 'dark'}
          onPress={() => void setThemeMode('dark')}
        />
      </Card>
      <NavCard
        icon="cloud-outline"
        title="Server connection"
        subtitle={connection.mode === 'local' ? 'Offline demo on this device' : connection.url}
        onPress={() => router.push('/connection')}
      />

      <Card style={{ gap: 2, marginTop: space.sm }}>
        <AppText variant="label">About</AppText>
        <Row left="Version" right={`${ENV.version}`} muted />
        <Row left="Build" right={ENV_LABEL[ENV.appEnv]} muted />
        <Row left="Data" right={connection.mode === 'local' ? 'On this device' : 'Server'} muted />
        <Divider />
        <AppText variant="caption">
          MockPOS is a training tool. Payments are simulated and receipts are not valid tax
          invoices.
        </AppText>
      </Card>

      {can(role, 'sale') ? (
        <Button
          title="Practice rush: add 8 orders"
          icon="flash-outline"
          variant="secondary"
          loading={rush.pending}
          onPress={() => void rush.run(8)}
        />
      ) : null}
      {connection.mode === 'local' && can(role, 'settings.edit') ? (
        <Button title="Reset demo data" icon="refresh" variant="secondary" onPress={onReset} />
      ) : null}
      <Button
        title="Lock / sign out"
        icon="lock-closed"
        variant="danger"
        onPress={() => void logout()}
      />
    </ScrollView>
  );
}
