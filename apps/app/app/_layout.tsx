import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isPosError } from '@mockpos/core';
import { PosProvider, usePos } from '../src/services/pos';
import { FeedbackProvider } from '../src/ui/feedback';
import { colors, onThemeChange } from '../src/ui/theme';
import { loadTheme } from '../src/ui/themeStorage';

function Gate() {
  const { ready, session } = usePos();
  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primary,
        }}
      >
        <ActivityIndicator color={colors.white} size="large" />
      </View>
    );
  }
  return (
    // Screen order matters: Stack falls back to the first accessible screen when a guard flips.
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.primaryDark },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(main)" options={{ headerShown: false }} />
        <Stack.Screen name="cart" options={{ title: 'Current order' }} />
        <Stack.Screen name="checkout/[id]" options={{ title: 'Payment', gestureEnabled: false }} />
        <Stack.Screen name="invoice/[id]" options={{ title: 'Invoice' }} />
        <Stack.Screen name="order/[id]" options={{ title: 'Order' }} />
        <Stack.Screen name="shift" options={{ title: 'Cash drawer & shift' }} />
        <Stack.Screen name="staff" options={{ title: 'Staff' }} />
        <Stack.Screen name="settings" options={{ title: 'Business settings' }} />
        <Stack.Screen name="customers" options={{ title: 'Customers' }} />
        <Stack.Screen name="inventory" options={{ title: 'Inventory' }} />
        <Stack.Screen name="zreport" options={{ title: 'End-of-day report' }} />
        <Stack.Screen name="training" options={{ title: 'Training' }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="display" options={{ headerShown: false }} />
      <Stack.Screen
        name="connection"
        options={{ title: 'Server connection', presentation: 'modal' }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Domain errors (validation, permissions) won't fix themselves, so only retry transport hiccups.
          // 'always': run requests even when the browser reports offline, so our own offline
          // handling (cached menu, outbox) takes over instead of React Query pausing them.
          queries: {
            networkMode: 'always',
            retry: (count, err) => !isPosError(err) && count < 1,
            refetchOnWindowFocus: false,
            staleTime: 5000,
          },
          mutations: { networkMode: 'always' },
        },
      }),
  );
  // Colours are plain values read at render time, so a theme change remounts the UI below. The
  // PosProvider sits above the key, which keeps the session and data in place.
  const [themeKey, setThemeKey] = useState(0);
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    void loadTheme().then(() => setThemeReady(true));
    return onThemeChange(() => setThemeKey((k) => k + 1));
  }, []);
  if (!themeReady) return null;
  return (
    <QueryClientProvider client={client}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <PosProvider>
          <FeedbackProvider key={themeKey}>
            <Gate />
          </FeedbackProvider>
        </PosProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
