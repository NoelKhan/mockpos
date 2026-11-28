import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { addDays, type DailyReport } from '@mockpos/core';
import { useDailyReport, useFormat } from '../../src/hooks/queries';
import { useLayout } from '../../src/hooks/useLayout';
import { AppText, Button, Card, EmptyState, IconButton, Row } from '../../src/ui/components';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { colors, radius, space } from '../../src/ui/theme';

export default function ReportsScreen() {
  const { today, money } = useFormat();
  const { isWide } = useLayout();
  const router = useRouter();
  const [date, setDate] = useState<string | undefined>(undefined);
  const todayStr = today();

  // Start on "today" once settings (timezone) have loaded.
  useEffect(() => {
    if (!date) setDate(todayStr);
  }, [date, todayStr]);

  const query = useDailyReport(date);

  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.md,
        gap: space.md,
        maxWidth: 960,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton
          icon="chevron-back"
          label="Previous day"
          onPress={() => date && setDate(addDays(date, -1))}
        />
        <View style={{ alignItems: 'center' }}>
          <AppText variant="heading">{date === todayStr ? 'Today' : date}</AppText>
          {date === todayStr ? <AppText variant="caption">{date}</AppText> : null}
        </View>
        <IconButton
          icon="chevron-forward"
          label="Next day"
          onPress={() => date && date < todayStr && setDate(addDays(date, 1))}
        />
      </View>
      <Button
        title="End-of-day (Z) report"
        icon="document-text-outline"
        variant="secondary"
        onPress={() => date && router.push(`/zreport?date=${date}`)}
      />
      {date !== todayStr ? (
        <Button title="Jump to today" variant="ghost" size="sm" onPress={() => setDate(todayStr)} />
      ) : null}

      <QueryBoundary query={query}>
        {(r) =>
          r.orderCount === 0 && r.refunds.count === 0 ? (
            <EmptyState
              icon="stats-chart-outline"
              title="No sales yet"
              message="Ring up and pay for some orders to see the numbers here."
            />
          ) : (
            <ReportBody r={r} money={money} wide={isWide} />
          )
        }
      </QueryBoundary>
    </ScrollView>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card style={{ flex: 1, minWidth: 150, gap: 2 }}>
      <AppText variant="label">{label}</AppText>
      <AppText variant="title" style={{ fontSize: 24 }}>
        {value}
      </AppText>
      {hint ? <AppText variant="caption">{hint}</AppText> : null}
    </Card>
  );
}

function Bar({
  label,
  value,
  max,
  right,
}: {
  label: string;
  value: number;
  max: number;
  right: string;
}) {
  return (
    <View style={{ gap: 3 }}>
      <Row
        left={
          <AppText style={{ flex: 1 }} numberOfLines={1}>
            {label}
          </AppText>
        }
        right={right}
      />
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt }}>
        <View
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: colors.primary,
            width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`,
          }}
        />
      </View>
    </View>
  );
}

function ReportBody({
  r,
  money,
  wide,
}: {
  r: DailyReport;
  money: (c: number) => string;
  wide: boolean;
}) {
  const hours = r.hourly.filter((h) => h.orders > 0);
  const firstHour = hours.length ? Math.max(0, Math.min(...hours.map((h) => h.hour)) - 1) : 6;
  const lastHour = hours.length ? Math.min(23, Math.max(...hours.map((h) => h.hour)) + 1) : 18;
  const visible = r.hourly.filter((h) => h.hour >= firstHour && h.hour <= lastHour);
  const maxHour = Math.max(1, ...visible.map((h) => h.revenue));
  const maxItem = Math.max(1, ...r.topItems.map((i) => i.revenue));
  const maxCat = Math.max(1, ...r.byCategory.map((i) => i.revenue));

  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        <Kpi
          label="Total sales"
          value={money(r.total)}
          hint={`${r.orderCount} order${r.orderCount === 1 ? '' : 's'}`}
        />
        <Kpi label="Net (ex tax)" value={money(r.netSales)} hint={`Tax ${money(r.tax)}`} />
        <Kpi label="Average order" value={money(r.averageOrder)} />
        <Kpi label="Tips" value={money(r.tips)} />
      </View>

      <View
        style={{ flexDirection: wide ? 'row' : 'column', gap: space.md, alignItems: 'flex-start' }}
      >
        <Card style={{ flex: 1, width: '100%', gap: space.sm }}>
          <AppText variant="label">Payments</AppText>
          {(['cash', 'card', 'other'] as const).map((m) => (
            <Row
              key={m}
              left={`${m[0]?.toUpperCase()}${m.slice(1)} (${r.byPayment[m].count})`}
              right={money(r.byPayment[m].amount + r.byPayment[m].tips)}
            />
          ))}
          <Row left="Discounts given" right={money(r.discounts)} muted />
          <Row left={`Refunds (${r.refunds.count})`} right={money(r.refunds.amount)} muted />
          <Row left="Gross (before discounts)" right={money(r.grossSales)} muted />
        </Card>
        <Card style={{ flex: 1, width: '100%', gap: space.sm }}>
          <AppText variant="label">By category</AppText>
          {r.byCategory.map((c) => (
            <Bar
              key={c.name}
              label={`${c.name} (${c.quantity})`}
              value={c.revenue}
              max={maxCat}
              right={money(c.revenue)}
            />
          ))}
        </Card>
      </View>

      <Card style={{ gap: space.sm }}>
        <AppText variant="label">Top items</AppText>
        {r.topItems.map((i) => (
          <Bar
            key={i.name}
            label={`${i.name} × ${i.quantity}`}
            value={i.revenue}
            max={maxItem}
            right={money(i.revenue)}
          />
        ))}
      </Card>

      <Card style={{ gap: space.sm }}>
        <AppText variant="label">Sales by hour</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 120 }}>
          {visible.map((h) => (
            <View
              key={h.hour}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}
              accessibilityLabel={`${h.hour}:00 ${money(h.revenue)}, ${h.orders} orders`}
            >
              <View
                style={{
                  width: '100%',
                  borderRadius: radius.sm,
                  backgroundColor: h.revenue > 0 ? colors.accent : colors.surfaceAlt,
                  height: `${Math.max(3, (h.revenue / maxHour) * 100)}%`,
                }}
              />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {visible.map((h) => (
            <AppText
              key={h.hour}
              variant="caption"
              style={{ flex: 1, textAlign: 'center', fontSize: 10 }}
            >
              {h.hour}
            </AppText>
          ))}
        </View>
      </Card>
    </View>
  );
}
