import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import {
  REGION_PRESETS,
  TAX_ID_LABEL,
  validateTaxId,
  type HappyHour,
  type Region,
  type Settings,
} from '@mockpos/core';
import { HappyHourSheet } from '../src/features/settings/HappyHourSheet';
import { useCatalog, usePosMutation, useSettings } from '../src/hooks/queries';
import { useFeedback } from '../src/ui/feedback';
import { AppText, Button, Card, Chip, TextField } from '../src/ui/components';
import { usePos } from '../src/services/pos';
import { PrinterPreviewSheet, usePrinter } from '../src/services/printing';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { space } from '../src/ui/theme';
import { ToggleRow } from '../src/ui/ToggleRow';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function SettingsScreen() {
  const query = useSettings();
  return <QueryBoundary query={query}>{(s) => <SettingsForm initial={s} />}</QueryBoundary>;
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [form, setForm] = useState({
    ...initial,
    taxRate: String(initial.taxRate),
    tipPresets: initial.tipPresets.join(', '),
    tables: initial.tables.map((t) => `${t.label}:${t.seats}`).join(', '),
    loyaltyStamps: String(initial.loyaltyStampsForReward),
    printerPort: String(initial.printerPort),
  });
  const { api } = usePos();
  const catalog = useCatalog();
  const [editingRule, setEditingRule] = useState<HappyHour | null | undefined>(undefined);
  const printer = usePrinter();
  const { toastError } = useFeedback();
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
  const tables = form.tables
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const [label = '', seats = '4'] = t.split(':');
      return {
        label: label.trim().slice(0, 20),
        seats: Math.min(50, Math.max(1, parseInt(seats, 10) || 4)),
      };
    })
    .filter((t) => t.label)
    .slice(0, 40);
  const stampsForReward = Math.min(100, Math.max(1, parseInt(form.loyaltyStamps, 10) || 10));
  const port = parseInt(form.printerPort, 10);
  const taxCheck = form.taxId.trim() ? validateTaxId(form.region, form.taxId) : null;
  const applyRegion = (region: Region) => {
    const preset = REGION_PRESETS[region];
    setForm((f) => ({
      ...f,
      ...preset.patch,
      taxRate: String(preset.patch.taxRate),
      timezone: preset.patch.timezone ?? f.timezone,
    }));
  };
  const { loyaltyStamps: _stamps, ...rest } = form;
  const valid =
    Number.isInteger(port) &&
    port > 0 &&
    port < 65536 &&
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
      <AppText variant="label">Region</AppText>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        {(Object.keys(REGION_PRESETS) as Region[]).map((r) => (
          <Chip key={r} label={r} selected={form.region === r} onPress={() => applyRegion(r)} />
        ))}
      </View>
      <AppText variant="caption">
        {REGION_PRESETS[form.region].label}. {REGION_PRESETS[form.region].note} Choosing a region
        sets currency, tax and wording and the rules the tax check uses.
      </AppText>

      <AppText variant="label" style={{ marginTop: space.md }}>
        Business (printed on invoices)
      </AppText>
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
        label={`Tax ID (${TAX_ID_LABEL[form.region]})`}
        value={form.taxId}
        onChangeText={(v) => set('taxId', v)}
        maxLength={40}
        error={taxCheck && !taxCheck.valid ? taxCheck.reason : undefined}
        hint={
          taxCheck?.valid
            ? `Valid: ${taxCheck.formatted}`
            : `Example: ${REGION_PRESETS[form.region].sampleTaxId}`
        }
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
      <TextField
        label="Tables (label:seats, ...)"
        value={form.tables}
        onChangeText={(v) => set('tables', v)}
        placeholder="1:2, 2:2, 3:4"
        hint="Shown as quick picks for dine-in orders."
      />
      <ToggleRow
        label="Require an open shift"
        hint="Payments are blocked until the till is opened."
        value={form.requireOpenShift}
        onChange={(v) => set('requireOpenShift', v)}
      />

      <AppText variant="label" style={{ marginTop: space.md }}>
        Happy hours
      </AppText>
      <AppText variant="caption">
        Automatic percent off during set hours. The price is fixed when an order is opened, and the
        best matching rule applies (they do not stack with each other).
      </AppText>
      {form.happyHours.map((h) => (
        <Card key={h.id} onPress={() => setEditingRule(h)} style={{ gap: 2 }}>
          <AppText bold>
            {h.name}: {h.percent}% off
          </AppText>
          <AppText variant="caption">
            {h.days.map((d) => DAY_NAMES[d]).join(' ')} {h.start}-{h.end}
          </AppText>
        </Card>
      ))}
      <Button
        title="Add happy hour"
        variant="secondary"
        icon="time-outline"
        onPress={() => setEditingRule(null)}
      />
      <HappyHourSheet
        rule={editingRule}
        categories={catalog.data?.categories ?? []}
        onClose={() => setEditingRule(undefined)}
        onDelete={(id) => {
          set(
            'happyHours',
            form.happyHours.filter((h) => h.id !== id),
          );
          setEditingRule(undefined);
        }}
        onSave={(rule) => {
          const exists = form.happyHours.some((h) => h.id === rule.id);
          set(
            'happyHours',
            exists
              ? form.happyHours.map((h) => (h.id === rule.id ? rule : h))
              : [...form.happyHours, rule],
          );
          setEditingRule(undefined);
        }}
      />

      <AppText variant="label" style={{ marginTop: space.md }}>
        Loyalty
      </AppText>
      <ToggleRow
        label="Stamp card"
        hint="Eligible drinks earn a stamp. Enough stamps give a free drink."
        value={form.loyaltyEnabled}
        onChange={(v) => set('loyaltyEnabled', v)}
      />
      {form.loyaltyEnabled ? (
        <TextField
          label="Stamps for a free drink"
          value={form.loyaltyStamps}
          onChangeText={(v) => set('loyaltyStamps', v.replace(/\D/g, ''))}
          keyboardType="number-pad"
          maxLength={3}
        />
      ) : null}

      <AppText variant="label" style={{ marginTop: space.md }}>
        Receipt printer
      </AppText>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 2 }}>
          <TextField
            label="Host"
            value={form.printerHost}
            onChangeText={(v) => set('printerHost', v)}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="virtual or 192.168.1.50"
            hint="Server mode only. Type virtual to simulate a printer. Private LAN addresses only."
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Port"
            value={form.printerPort}
            onChangeText={(v) => set('printerPort', v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            maxLength={5}
          />
        </View>
      </View>
      {api.printDocument ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            style={{ flex: 1 }}
            title="Test print"
            variant="secondary"
            icon="print-outline"
            onPress={() =>
              void printer.print(
                { kind: 'test' },
                'MockPOS test print\nIf you can read this, the printer works.',
                'Test print',
              )
            }
          />
          <Button
            style={{ flex: 1 }}
            title="Open drawer"
            variant="secondary"
            icon="lock-open-outline"
            onPress={() =>
              void api.printDocument?.({ kind: 'drawer', openDrawer: true }).catch(toastError)
            }
          />
        </View>
      ) : (
        <AppText variant="caption">Connect to a server to use a network printer.</AppText>
      )}
      <PrinterPreviewSheet preview={printer.preview} onClose={printer.closePreview} />

      <Button
        title="Save settings"
        size="lg"
        disabled={!valid}
        loading={save.pending}
        onPress={() =>
          void save.run({
            ...rest,
            tables,
            loyaltyStampsForReward: stampsForReward,
            printerPort: port,
            taxRate: rate,
            tipPresets: tips.slice(0, 5),
            currency: form.currency.toUpperCase(),
          })
        }
      />
    </ScrollView>
  );
}
