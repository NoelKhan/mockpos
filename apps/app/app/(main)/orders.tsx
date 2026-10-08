import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { formatOrderNumber, formatTime, type OrderFilter } from '@mockpos/core';
import { useFormat, useOrders } from '../../src/hooks/queries';
import { useScreenFocused } from '../../src/hooks/useFocus';
import { AppText, Badge, Card, EmptyState, SegmentedControl } from '../../src/ui/components';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import {
  FULFILLMENT_LABEL,
  FULFILLMENT_TONE,
  itemSummary,
  STATUS_LABEL,
  STATUS_TONE,
} from '../../src/ui/orderUi';
import { colors, space } from '../../src/ui/theme';

type Tab = 'open' | 'today' | 'all';

export default function OrdersScreen() {
  const router = useRouter();
  const { money, today, locale, timezone } = useFormat();
  const [tab, setTab] = useState<Tab>('today');
  const focused = useScreenFocused();

  const filter: OrderFilter =
    tab === 'open'
      ? { statuses: ['open'] }
      : tab === 'today'
        ? { businessDate: today() }
        : { limit: 150 };
  const query = useOrders(filter, { poll: focused });

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: space.md, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <SegmentedControl<Tab>
          options={[
            { value: 'open', label: 'Unpaid' },
            { value: 'today', label: 'Today' },
            { value: 'all', label: 'Recent' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      <QueryBoundary query={query}>
        {(orders) => (
          <FlatList
            data={orders}
            keyExtractor={(o) => o.id}
            refreshControl={
              <RefreshControl
                refreshing={query.isRefetching}
                onRefresh={() => void query.refetch()}
              />
            }
            contentContainerStyle={{
              padding: space.md,
              gap: space.sm,
              maxWidth: 720,
              width: '100%',
              alignSelf: 'center',
            }}
            ListEmptyComponent={
              <EmptyState
                icon="receipt-outline"
                title="No orders"
                message={
                  tab === 'open'
                    ? 'Nothing waiting for payment.'
                    : 'Orders you ring up will appear here.'
                }
              />
            }
            renderItem={({ item: o }) => (
              <Card onPress={() => router.push(`/order/${o.id}`)} style={{ gap: space.xs }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <AppText variant="heading">
                    {formatOrderNumber(o.number)}
                    {o.customerName ? ` · ${o.customerName}` : ''}
                  </AppText>
                  <AppText variant="heading">{money(o.totals.total)}</AppText>
                </View>
                <AppText variant="caption" numberOfLines={2}>
                  {itemSummary(o)}
                </AppText>
                <View
                  style={{
                    flexDirection: 'row',
                    gap: space.sm,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <Badge label={STATUS_LABEL[o.status]} tone={STATUS_TONE[o.status]} />
                  {o.status === 'open' || o.status === 'paid' ? (
                    <Badge
                      label={FULFILLMENT_LABEL[o.fulfillment]}
                      tone={FULFILLMENT_TONE[o.fulfillment]}
                    />
                  ) : null}
                  <AppText variant="caption" color={colors.textMuted}>
                    {o.type === 'dine_in'
                      ? `Dine-in${o.tableLabel ? ` ${o.tableLabel}` : ''}`
                      : 'Takeaway'}{' '}
                    · {formatTime(o.createdAt, locale, timezone)} · {o.staffName}
                  </AppText>
                </View>
              </Card>
            )}
          />
        )}
      </QueryBoundary>
    </View>
  );
}
