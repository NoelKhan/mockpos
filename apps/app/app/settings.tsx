import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Settings } from '@mockpos/core';
import { usePosMutation, useSettings } from '../src/hooks/queries';
import { AppText, Button, Chip, TextField } from '../src/ui/components';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { space } from '../src/ui/theme';
import { ToggleRow } from '../src/ui/ToggleRow';

export default function SettingsScreen() {
  const query = useSettings();
  return <QueryBoundary query={query}>{(s) => <SettingsForm initial={s} />}</QueryBoundary>;
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [form, setForm] = useState({
    ...initial,
    taxRate: String(initial.taxRate),
    tipPresets: initial.tipPresets.join(', '),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const save = usePosMutation(
    (api, patch: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(patch),
    {
      invalidate: [['settings'], ['invoice'], ['report']],
      successMessage: 'Settings saved',
    },
  );

  const rate = Number(form.taxRate);
  const tips = form.tipPresets
    .split(',')
    .map((t) => parseInt(t.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const valid =
    form.businessName.trim().length > 0 &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= 100 &&
    /^[A-Za-z]{3}$/.test(form.currency);

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.md,
        maxWidth: 640,
        width: '100%',
        alignSelf: 'center',
      }}
      keyboardShouldPersistTaps="handled"
    >
      <AppText variant="label">Business (printed on invoices)</AppText>
      <TextField
        label="Business name"
        value={form.businessName}
        onChangeText={(v) => set('businessName', v)}
        maxLength={80}
      />
      <TextField
        label="Address"
        value={form.address}
        onChangeText={(v) => set('address', v)}
        maxLength={160}
      />
      <TextField
        label="Phone"
        value={form.phone}
        onChangeText={(v) => set('phone', v)}
        maxLength={40}
      />
      <TextField
        label="Tax ID (ABN / VAT / EIN)"
        value={form.taxId}
        onChangeText={(v) => set('taxId', v)}
        maxLength={40}
      />
      <TextField
        label="Receipt footer"
        value={form.receiptFooter}
        onChangeText={(v) => set('receiptFooter', v)}
        maxLength={200}
        multiline
      />

      <AppText variant="label" style={{ marginTop: space.md }}>
        Tax
      </AppText>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Tax name"
            value={form.taxName}
            onChangeText={(v) => set('taxName', v)}
            maxLength={20}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Rate %"
            value={form.taxRate}
            onChangeText={(v) => set('taxRate', v)}
            keyboardType="decimal-pad"
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Chip
          label="Prices include tax (GST/VAT)"
          selected={form.taxMode === 'inclusive'}
          onPress={() => set('taxMode', 'inclusive')}
        />
        <Chip
          label="Tax added on top (US)"
          selected={form.taxMode === 'exclusive'}
          onPress={() => set('taxMode', 'exclusive')}
        />
      </View>

      <AppText variant="label" style={{ marginTop: space.md }}>
        Regional
      </AppText>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Currency"
            value={form.currency}
            onChangeText={(v) => set('currency', v.toUpperCase())}
            maxLength={3}
            autoCapitalize="characters"
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Locale"
            value={form.locale}
            onChangeText={(v) => set('locale', v)}
            autoCapitalize="none"
            placeholder="en-AU"
          />
        </View>
      </View>
      <TextField
        label="Timezone"
        value={form.timezone}
        onChangeText={(v) => set('timezone', v)}
        autoCapitalize="none"
        placeholder="Australia/Sydney"
        hint="Sets the business day for order numbers and reports."
      />

      <AppText variant="label" style={{ marginTop: space.md }}>
        Checkout
      </AppText>
      <TextField
        label="Tip presets (%)"
        value={form.tipPresets}
        onChangeText={(v) => set('tipPresets', v)}
        placeholder="10, 15, 20"
      />
      <TextField
        label="Invoice prefix"
        value={form.invoicePrefix}
        onChangeText={(v) => set('invoicePrefix', v)}
        maxLength={8}
        autoCapitalize="characters"
      />
      <ToggleRow
        label="Require an open shift"
        hint="Payments are blocked until the till is opened."
        value={form.requireOpenShift}
        onChange={(v) => set('requireOpenShift', v)}
      />

      <Button
        title="Save settings"
        size="lg"
        disabled={!valid}
        loading={save.pending}
        onPress={() =>
          void save.run({
            ...form,
            taxRate: rate,
            tipPresets: tips.slice(0, 5),
            currency: form.currency.toUpperCase(),
          })
        }
      />
    </ScrollView>
  );
}
