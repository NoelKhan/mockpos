import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { formatOrderNumber, formatTime, type Order, type OrderFilter } from '@mockpos/core';
import { useFormat, useOrders, useSettings } from '../../src/hooks/queries';
import { useCart } from '../../src/state/cart';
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

type Tab = 'open' | 'today' | 'all' | 'tables';

export default function OrdersScreen() {
  const router = useRouter();
  const { money, today, locale, timezone } = useFormat();
  const [tab, setTab] = useState<Tab>('today');
  const focused = useScreenFocused();

  const filter: OrderFilter =
    tab === 'open' || tab === 'tables'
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
            { value: 'tables', label: 'Tables' },
            { value: 'open', label: 'Unpaid' },
            { value: 'today', label: 'Today' },
            { value: 'all', label: 'Recent' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      <QueryBoundary query={query}>
        {(orders) =>
          tab === 'tables' ? (
            <TableFloor orders={orders} />
          ) : (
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
          )
        }
      </QueryBoundary>
    </View>
  );
}

/** Which tables have an unpaid tab. A free table starts a dine-in order for it. */
function TableFloor({ orders }: { orders: Order[] }) {
  const router = useRouter();
  const settings = useSettings();
  const { money } = useFormat();
  const setMeta = useCart((s) => s.setMeta);
  const tables = settings.data?.tables ?? [];
  const byTable = new Map<string, Order[]>();
  for (const o of orders) {
    if (o.type !== 'dine_in' || !o.tableLabel) continue;
    byTable.set(o.tableLabel, [...(byTable.get(o.tableLabel) ?? []), o]);
  }

  if (tables.length === 0) {
    return (
      <EmptyState
        icon="grid-outline"
        title="No tables set up"
        message="Add tables in More, Business settings."
      />
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: space.sm,
        padding: space.md,
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      {tables.map((t) => {
        const tabs = byTable.get(t.label) ?? [];
        const total = tabs.reduce((sum, o) => sum + o.balanceDue, 0);
        return (
          <Card
            key={t.label}
            onPress={() => {
              const first = tabs[0];
              if (first) {
                router.push(`/order/${first.id}`);
              } else {
                setMeta({ type: 'dine_in', tableLabel: t.label });
                router.navigate('/');
              }
            }}
            style={{
              width: 150,
              gap: 2,
              borderWidth: 2,
              borderColor: tabs.length ? colors.warning : colors.success,
            }}
          >
            <AppText variant="heading">Table {t.label}</AppText>
            <AppText variant="caption">{t.seats} seats</AppText>
            <Badge
              label={tabs.length ? `${money(total)} due` : 'Free'}
              tone={tabs.length ? 'warning' : 'success'}
            />
          </Card>
        );
      })}
    </View>
  );
}
