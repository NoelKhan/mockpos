import { useEffect, useState } from 'react';
import { validateTaxId, TAX_ID_LABEL, type Customer, type Region } from '@mockpos/core';
import { usePosMutation } from '../../hooks/queries';
import { AppText, Button, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { colors } from '../../ui/theme';

interface Props {
  /** `undefined` = closed, `null` = new customer. */
  customer: Customer | null | undefined;
  region: Region;
  onClose: () => void;
  onSaved?: (customer: Customer) => void;
}

/** Create or edit a customer. A valid tax ID lets the till print a proper business invoice. */
export function CustomerEditor({ customer, region, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    businessName: '',
    taxId: '',
    address: '',
    notes: '',
  });

  useEffect(() => {
    if (customer === undefined) return;
    setForm({
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      email: customer?.email ?? '',
      businessName: customer?.businessName ?? '',
      taxId: customer?.taxId ?? '',
      address: customer?.address ?? '',
      notes: customer?.notes ?? '',
    });
  }, [customer]);

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  const save = usePosMutation(
    (api, input: Parameters<typeof api.upsertCustomer>[0]) => api.upsertCustomer(input),
    {
      invalidate: [['customers']],
      successMessage: 'Customer saved',
      onSuccess: (saved) => {
        onSaved?.(saved);
        onClose();
      },
    },
  );

  const taxCheck = form.taxId.trim() ? validateTaxId(region, form.taxId) : null;

  return (
    <Sheet
      visible={customer !== undefined}
      onClose={onClose}
      title={customer ? 'Edit customer' : 'New customer'}
      footer={
        <Button
          title="Save customer"
          disabled={!form.name.trim()}
          loading={save.pending}
          onPress={() => void save.run({ ...form, id: customer?.id })}
        />
      }
    >
      <TextField label="Name" value={form.name} onChangeText={set('name')} maxLength={60} />
      <TextField
        label="Mobile"
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
      />
      <TextField
        label="Email"
        value={form.email}
        onChangeText={set('email')}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <AppText variant="label">For business invoices (optional)</AppText>
      <TextField
        label="Business name"
        value={form.businessName}
        onChangeText={set('businessName')}
        maxLength={80}
      />
      <TextField
        label={TAX_ID_LABEL[region]}
        value={form.taxId}
        onChangeText={set('taxId')}
        autoCapitalize="characters"
        maxLength={40}
      />
      {taxCheck ? (
        <AppText variant="caption" bold color={taxCheck.valid ? colors.success : colors.danger}>
          {taxCheck.valid ? `${taxCheck.formatted}: ` : ''}
          {taxCheck.reason}
        </AppText>
      ) : null}
      <TextField
        label="Address"
        value={form.address}
        onChangeText={set('address')}
        maxLength={160}
        multiline
      />
      <TextField label="Notes" value={form.notes} onChangeText={set('notes')} maxLength={200} />
    </Sheet>
  );
}
