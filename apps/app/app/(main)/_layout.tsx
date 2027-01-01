import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Tabs } from 'expo-router';
import { type ColorValue, Text, View } from 'react-native';
import { can } from '@mockpos/core';
import { ENV, ENV_LABEL } from '../../src/config/env';
import { useLiveUpdates } from '../../src/hooks/useLiveUpdates';
import { RAIL_WIDTH, useLayout } from '../../src/hooks/useLayout';
import { usePos } from '../../src/services/pos';
import { IconButton } from '../../src/ui/components';
import { ConnectionBanner } from '../../src/ui/ConnectionBanner';
import { colors, font, space } from '../../src/ui/theme';

function HeaderRight() {
  const { session, connection, logout } = usePos();
  const { isWide } = useLayout();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.sm }}
    >
      {connection.mode === 'local' ? <Pill label="DEMO" /> : null}
      {!ENV.isProduction ? <Pill label={ENV_LABEL[ENV.appEnv]} /> : null}
      {isWide && session ? (
        <Text style={{ color: colors.white, fontSize: font.sm }}>
          {session.staff.name} · {session.staff.role}
        </Text>
      ) : null}
      <IconButton
        icon="lock-closed"
        label="Lock and sign out"
        color={colors.white}
        size={20}
        onPress={() => void logout()}
      />
    </View>
  );
}

function Pill({ label }: { label: string }) {
  return (
    <View
      style={{
        backgroundColor: colors.accent,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <Text style={{ color: colors.white, fontSize: 11, fontWeight: '800' }}>{label}</Text>
    </View>
  );
}

export default function MainLayout() {
  const { session } = usePos();
  const { isWide } = useLayout();
  useLiveUpdates();
  const role = session?.staff.role;
  const icon =
    (name: IoniconsIconName) =>
    ({ color, size }: { color: ColorValue; size: number }) => (
      <Ionicons name={name} color={color} size={size} />
    );

  return (
    <View style={{ flex: 1 }}>
      <ConnectionBanner />
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: colors.primaryDark },
          headerTintColor: colors.white,
          headerTitleStyle: { fontWeight: '700' },
          headerRight: () => <HeaderRight />,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarPosition: isWide ? 'left' : 'bottom',
          tabBarVariant: isWide ? 'material' : 'uikit',
          tabBarLabelPosition: 'below-icon',
          // Fixed-width rail on wide screens; the register grid maths assumes this width (see RAIL_WIDTH).
          tabBarStyle: isWide
            ? { backgroundColor: colors.surface, borderColor: colors.border, width: RAIL_WIDTH }
            : { backgroundColor: colors.surface, borderColor: colors.border },
          sceneStyle: { backgroundColor: colors.bg },
        }}
      >
        {/* Baristas don't ring up sales; they start on the bar queue instead. expo-router 58.1 warns
            that links here are deprecated, but the route name "bar" leaves the web address at "/". */}
        <Tabs.Protected guard={can(role, 'sale')} redirectTo="/bar">
          <Tabs.Screen name="index" options={{ title: 'Register', tabBarIcon: icon('cafe') }} />
        </Tabs.Protected>
        <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: icon('receipt') }} />
        <Tabs.Screen name="bar" options={{ title: 'Bar', tabBarIcon: icon('timer') }} />
        <Tabs.Screen name="menu" options={{ title: 'Menu', tabBarIcon: icon('restaurant') }} />
        {/* A guard, not `href: null`: a hidden tab can still be opened by a link. */}
        <Tabs.Protected guard={can(role, 'reports.view')}>
          <Tabs.Screen
            name="reports"
            options={{ title: 'Reports', tabBarIcon: icon('stats-chart') }}
          />
        </Tabs.Protected>
        <Tabs.Screen
          name="more"
          options={{ title: 'More', tabBarIcon: icon('ellipsis-horizontal') }}
        />
      </Tabs>
    </View>
  );
}
