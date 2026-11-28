import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Customer } from '@mockpos/core';
import { CustomerEditor } from '../src/features/customers/CustomerEditor';
import { useCustomers, useFormat, useSettings } from '../src/hooks/queries';
import { AppText, Badge, Button, Card, EmptyState, TextField } from '../src/ui/components';
import { space } from '../src/ui/theme';

export default function CustomersScreen() {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Customer | null | undefined>(undefined);
  const { money } = useFormat();
  const settings = useSettings();
  const query = useCustomers(search.trim());
  const customers = query.data ?? [];
  const target = settings.data?.loyaltyStampsForReward ?? 10;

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
      <Button title="New customer" icon="person-add-outline" onPress={() => setEditing(null)} />
      <TextField
        value={search}
        onChangeText={setSearch}
        placeholder="Search name, mobile, email or business"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {customers.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No customers"
          message="Add regulars to collect stamps and bill businesses with their tax ID."
        />
      ) : (
        customers.map((c) => (
          <Card key={c.id} onPress={() => setEditing(c)} style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
              <AppText bold style={{ flex: 1 }}>
                {c.name}
              </AppText>
              {settings.data?.loyaltyEnabled ? (
                <Badge
                  label={`${c.stamps}/${target} stamps`}
                  tone={c.stamps >= target ? 'success' : 'neutral'}
                />
              ) : null}
            </View>
            <AppText variant="caption">
              {[c.businessName, c.phone, c.email].filter(Boolean).join(' · ') ||
                'No contact details'}
            </AppText>
            <AppText variant="caption">
              {c.visits} visit{c.visits === 1 ? '' : 's'} · {money(c.spend)} spent
              {c.taxId ? ` · ${c.taxId}` : ''}
            </AppText>
          </Card>
        ))
      )}
      <CustomerEditor
        customer={editing}
        region={settings.data?.region ?? 'AU'}
        onClose={() => setEditing(undefined)}
        onSaved={() => setEditing(undefined)}
      />
    </ScrollView>
  );
}
