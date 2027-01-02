import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { HttpPosApi } from '@mockpos/core';
import { usePos, type Mode } from '../src/services/pos';
import { AppText, Button, Card, Chip, TextField } from '../src/ui/components';
import { errorMessage, useFeedback } from '../src/ui/feedback';
import { colors, space } from '../src/ui/theme';

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export default function ConnectionScreen() {
  const router = useRouter();
  const { connection, session, setConnection } = usePos();
  const { toast, toastError } = useFeedback();
  const [mode, setMode] = useState<Mode>(connection.mode);
  const [url, setUrl] = useState(connection.url);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Saving signs out, which removes the screens below this one, so there may be nothing to go back
  // to. The sign-in screen only exists once the session is gone, hence the wait for it.
  useEffect(() => {
    if (saved && !session) router.dismissTo('/login');
  }, [saved, session, router]);

  const target = normalizeUrl(url);
  const canSave = mode === 'local' || target.length > 0;

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const h = await new HttpPosApi({ baseUrl: target, timeoutMs: 5000 }).health();
      setResult({ ok: true, text: `Connected: MockPOS server v${h.version} (${h.environment})` });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await setConnection({ mode, url: mode === 'remote' ? target : '' });
      toast(mode === 'local' ? 'Using offline demo mode' : 'Server connection saved', 'success');
      setSaved(true);
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.md,
        maxWidth: 560,
        width: '100%',
        alignSelf: 'center',
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={{ gap: space.sm }}>
        <AppText variant="label">Where is the data stored?</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Chip
            label="Offline demo (this device)"
            selected={mode === 'local'}
            onPress={() => setMode('local')}
          />
          <Chip
            label="MockPOS server"
            selected={mode === 'remote'}
            onPress={() => setMode('remote')}
          />
        </View>
        <AppText variant="caption">
          {mode === 'local'
            ? 'Everything runs on this device with sample data. Great for practising alone; other devices will not see your orders.'
            : 'Phones, tablets and the desktop app share one menu, order queue and till through the server.'}
        </AppText>
      </Card>

      {mode === 'remote' ? (
        <Card style={{ gap: space.md }}>
          <TextField
            label="Server URL"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.1.20:4000"
          />
          {Platform.OS !== 'web' ? (
            <AppText variant="caption">
              On a real phone use your computer&apos;s network address (not localhost), e.g.
              http://192.168.1.20:4000, or your deployed https URL.
            </AppText>
          ) : null}
          <Button
            title="Test connection"
            variant="secondary"
            icon="pulse"
            disabled={!target}
            loading={testing}
            onPress={test}
          />
          {result ? (
            <AppText bold color={result.ok ? colors.success : colors.danger}>
              {result.text}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      <Button
        title="Save connection"
        size="lg"
        disabled={!canSave}
        loading={saving}
        onPress={save}
      />
      <AppText variant="caption" align="center">
        Saving signs everyone out of this device.
      </AppText>
    </ScrollView>
  );
}
