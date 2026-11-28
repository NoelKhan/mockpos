import { useState } from 'react';
import { View } from 'react-native';
import type { Customer, Region } from '@mockpos/core';
import { useCustomers, useFormat } from '../../hooks/queries';
import { AppText, Badge, Button, Card, EmptyState, TextField } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { space } from '../../ui/theme';
import { CustomerEditor } from './CustomerEditor';

interface Props {
  visible: boolean;
  region: Region;
  stampsForReward: number;
  loyaltyEnabled: boolean;
  onClose: () => void;
  onPick: (customer: Customer) => void;
}

/** Find a customer by name, mobile or email, or create one on the spot. */
export function CustomerSheet({
  visible,
  region,
  stampsForReward,
  loyaltyEnabled,
  onClose,
  onPick,
}: Props) {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState<null | undefined>(undefined);
  const { money } = useFormat();
  const query = useCustomers(search.trim(), visible);

  return (
    <>
      <Sheet
        visible={visible}
        onClose={onClose}
        title="Customer"
        footer={
          <Button
            title="New customer"
            icon="person-add-outline"
            onPress={() => setCreating(null)}
          />
        }
      >
        <TextField
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, mobile or email"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <View style={{ gap: space.sm }}>
          {(query.data ?? []).map((c) => (
            <Card key={c.id} onPress={() => onPick(c)} style={{ gap: 2 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <AppText bold>{c.name}</AppText>
                {loyaltyEnabled ? (
                  <Badge
                    label={`${c.stamps}/${stampsForReward} stamps`}
                    tone={c.stamps >= stampsForReward ? 'success' : 'neutral'}
                  />
                ) : null}
              </View>
              <AppText variant="caption">
                {[c.phone, c.businessName].filter(Boolean).join(' · ') || 'No contact details'}
              </AppText>
              <AppText variant="caption">
                {c.visits} visit{c.visits === 1 ? '' : 's'} · {money(c.spend)} spent
              </AppText>
            </Card>
          ))}
          {query.data && query.data.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="No customers found"
              message="Create a new customer to start their loyalty card."
            />
          ) : null}
        </View>
      </Sheet>
      <CustomerEditor
        customer={creating}
        region={region}
        onClose={() => setCreating(undefined)}
        onSaved={onPick}
      />
    </>
  );
}
