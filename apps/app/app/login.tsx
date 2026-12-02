import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEMO_STAFF } from '@mockpos/core';
import { ENV, ENV_LABEL } from '../src/config/env';
import { usePos } from '../src/services/pos';
import { AppText, Button } from '../src/ui/components';
import { errorMessage } from '../src/ui/feedback';
import { Keypad } from '../src/ui/Keypad';
import { colors, font, radius, space } from '../src/ui/theme';

const MIN_PIN = 4;

export default function LoginScreen() {
  const { login, connection } = usePos();
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (value: string) => {
    setBusy(true);
    setError('');
    try {
      await login(value);
    } catch (err) {
      setError(errorMessage(err));
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.primary }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: space.xl,
          gap: space.xl,
        }}
      >
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <Text style={{ fontSize: 56 }}>☕</Text>
          <Text style={{ color: colors.white, fontSize: font.xxl, fontWeight: '800' }}>
            MockPOS
          </Text>
          <AppText color={colors.primarySoft}>Enter your staff PIN</AppText>
        </View>

        <View
          accessibilityLabel={`${pin.length} digits entered`}
          style={{ flexDirection: 'row', gap: space.md, height: 20 }}
        >
          {Array.from({ length: Math.max(MIN_PIN, pin.length) }, (_, i) => (
            <View
              key={i}
              style={{
                width: 16,
                height: 16,
                borderRadius: 8,
                borderWidth: 2,
                borderColor: colors.white,
                backgroundColor: i < pin.length ? colors.white : 'transparent',
              }}
            />
          ))}
        </View>
        <View style={{ minHeight: 24 }}>
          {error ? (
            <AppText color="#FFD7D2" bold align="center">
              {error}
            </AppText>
          ) : null}
        </View>

        <View style={{ width: '100%', maxWidth: 340, gap: space.md }}>
          <Keypad
            onDigit={(d) => !busy && setPin((p) => (p.length < 8 ? p + d : p))}
            onBackspace={() => setPin((p) => p.slice(0, -1))}
          />
          <Button
            title="Sign in"
            size="lg"
            variant="secondary"
            disabled={pin.length < MIN_PIN}
            loading={busy}
            onPress={() => void submit(pin)}
          />
        </View>

        {!ENV.isProduction && connection.mode === 'local' ? (
          <View
            style={{
              backgroundColor: 'rgba(255,255,255,0.12)',
              borderRadius: radius.md,
              padding: space.md,
              gap: 2,
            }}
          >
            <AppText variant="label" color={colors.primarySoft}>
              Demo PINs
            </AppText>
            {DEMO_STAFF.map((s) => (
              <AppText key={s.pin} color={colors.white}>
                {s.pin} · {s.name} ({s.role})
              </AppText>
            ))}
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/connection')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm }}
        >
          <Ionicons
            name={connection.mode === 'local' ? 'phone-portrait-outline' : 'cloud-done-outline'}
            size={18}
            color={colors.primarySoft}
          />
          <AppText color={colors.primarySoft}>
            {connection.mode === 'local' ? 'Offline demo mode' : connection.url} ·{' '}
            {ENV_LABEL[ENV.appEnv]} v{ENV.version}
          </AppText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
