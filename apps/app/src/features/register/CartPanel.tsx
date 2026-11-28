import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { formatOrderNumber, type Catalog, type Settings } from '@mockpos/core';
import { ORDER_KEYS, useFormat, usePosMutation } from '../../hooks/queries';
import { usePos } from '../../services/pos';
import { CustomerSheet } from '../customers/CustomerSheet';
import { cartToOrderInput, priceCart, useCart } from '../../state/cart';
import {
  AppText,
  Badge,
  Button,
  Chip,
  Divider,
  EmptyState,
  IconButton,
  Row,
  SegmentedControl,
  Stepper,
  TextField,
} from '../../ui/components';
import { useFeedback } from '../../ui/feedback';
import { colors, radius, space } from '../../ui/theme';
import { DiscountSheet, discountLabel } from './DiscountSheet';
import { ItemModal } from './ItemModal';

interface Props {
  catalog: Catalog;
  settings: Settings;
}

export function CartPanel({ catalog, settings }: Props) {
  const router = useRouter();
  const { session } = usePos();
  const { money } = useFormat();
  const { toast, confirm } = useFeedback();
  const cart = useCart();
  const [discountOpen, setDiscountOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null);

  const priced = priceCart(cart, catalog, settings);
  const editing = cart.lines.find((l) => l.key === editKey) ?? null;
  const editingItem = editing ? (catalog.items.find((i) => i.id === editing.itemId) ?? null) : null;

  const save = usePosMutation(
    (api, input: ReturnType<typeof cartToOrderInput>) => api.saveOrder(input),
    { invalidate: ORDER_KEYS },
  );

  const persist = async () => {
    const order = await save.run(cartToOrderInput(useCart.getState()));
    if (order) cart.clear();
    return order;
  };

  const charge = async () => {
    const order = await persist();
    if (order) router.push(`/checkout/${order.id}`);
  };

  const park = async () => {
    const order = await persist();
    if (order) toast(`Order ${formatOrderNumber(order.number)} saved as open`, 'success');
  };

  const clear = async () => {
    if (
      cart.lines.length > 0 &&
      !(await confirm({
        title: 'Clear this order?',
        message: 'All items will be removed.',
        confirmLabel: 'Clear',
        destructive: true,
      }))
    )
      return;
    cart.clear();
  };

  const taxLabel =
    priced.totals.taxMode === 'inclusive'
      ? `incl. ${settings.taxName} ${settings.taxRate}%`
      : `${settings.taxName} ${settings.taxRate}%`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View
        style={{
          padding: space.md,
          gap: space.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <AppText variant="heading">
            {cart.editingOrderId ? 'Editing open order' : 'Current order'}
          </AppText>
          {cart.lines.length > 0 ? (
            <IconButton
              icon="trash-outline"
              label="Clear order"
              color={colors.danger}
              onPress={clear}
            />
          ) : null}
        </View>
        <SegmentedControl
          options={[
            { value: 'takeaway', label: 'Takeaway' },
            { value: 'dine_in', label: 'Dine-in' },
          ]}
          value={cart.type}
          onChange={(type) => cart.setMeta({ type })}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 2 }}>
            <TextField
              value={cart.customerName}
              onChangeText={(customerName) => cart.setMeta({ customerName })}
              placeholder="Name for cup"
              maxLength={60}
            />
          </View>
          {cart.type === 'dine_in' ? (
            <View style={{ flex: 1 }}>
              <TextField
                value={cart.tableLabel}
                onChangeText={(tableLabel) => cart.setMeta({ tableLabel })}
                placeholder="Table"
                maxLength={20}
              />
            </View>
          ) : null}
        </View>
        {cart.type === 'dine_in' && settings.tables.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {settings.tables.map((t) => (
              <Chip
                key={t.label}
                label={`Table ${t.label}`}
                selected={cart.tableLabel === t.label}
                onPress={() =>
                  cart.setMeta({ tableLabel: cart.tableLabel === t.label ? '' : t.label })
                }
              />
            ))}
          </ScrollView>
        ) : null}
        <View
          style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Button
            size="sm"
            variant="secondary"
            icon="person-outline"
            title={cart.customer ? cart.customer.name : 'Add customer'}
            onPress={() => setCustomerOpen(true)}
          />
          {cart.customer ? (
            <Button
              size="sm"
              variant="ghost"
              title="Remove"
              onPress={() => cart.setMeta({ customer: null, redeemReward: false })}
            />
          ) : null}
          {cart.customer && settings.loyaltyEnabled ? (
            <Badge
              label={`${cart.customer.stamps}/${settings.loyaltyStampsForReward} stamps`}
              tone={cart.customer.stamps >= settings.loyaltyStampsForReward ? 'success' : 'neutral'}
            />
          ) : null}
          {cart.customer &&
          settings.loyaltyEnabled &&
          cart.customer.stamps >= settings.loyaltyStampsForReward ? (
            <Chip
              label="Free drink"
              selected={cart.redeemReward}
              onPress={() => cart.setMeta({ redeemReward: !cart.redeemReward })}
            />
          ) : null}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.md, gap: space.sm, flexGrow: 1 }}
      >
        {priced.lines.length === 0 ? (
          <EmptyState
            icon="cafe-outline"
            title="No items yet"
            message="Tap items on the menu to start an order."
          />
        ) : (
          priced.lines.map(({ cart: line, priced: p, problem }) => {
            const item = catalog.items.find((i) => i.id === line.itemId);
            return (
              <View
                key={line.key}
                style={{
                  gap: space.xs,
                  borderWidth: 1,
                  borderColor: problem ? colors.danger : colors.border,
                  borderRadius: radius.md,
                  padding: space.sm,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => setEditKey(line.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item?.name ?? 'item'}`}
                  >
                    <AppText bold numberOfLines={2}>
                      {item?.icon} {item?.name ?? 'Unknown item'}
                    </AppText>
                    {p && p.modifiers.length > 0 ? (
                      <AppText variant="caption">
                        {p.modifiers.map((m) => m.name).join(', ')}
                      </AppText>
                    ) : null}
                    {line.note ? (
                      <AppText variant="caption" color={colors.accent}>
                        Note: {line.note}
                      </AppText>
                    ) : null}
                    {problem ? (
                      <AppText variant="caption" color={colors.danger}>
                        {problem}
                      </AppText>
                    ) : null}
                  </Pressable>
                  <AppText bold>{p ? money(p.lineTotal) : '--'}</AppText>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Stepper
                    value={line.quantity}
                    onChange={(quantity) => cart.updateLine(line.key, { quantity })}
                  />
                  <IconButton
                    icon="close-circle-outline"
                    label={`Remove ${item?.name ?? 'item'}`}
                    color={colors.textMuted}
                    onPress={() => cart.removeLine(line.key)}
                  />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <View
        style={{
          padding: space.md,
          gap: space.xs,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.bg,
        }}
      >
        <Row left="Subtotal" right={money(priced.totals.subtotal)} muted />
        {cart.discount && cart.discount.value > 0 ? (
          <Row
            left={<Badge label={discountLabel(cart.discount, money)} tone="success" />}
            right={`-${money(Math.max(0, priced.totals.discount - priced.reward - (priced.promo?.amount ?? 0)))}`}
          />
        ) : null}
        {priced.promo ? (
          <Row
            left={<Badge label={`Happy hour: ${priced.promo.name}`} tone="info" />}
            right={`-${money(priced.promo.amount)}`}
          />
        ) : null}
        {priced.reward > 0 ? (
          <Row
            left={<Badge label="Loyalty reward" tone="success" />}
            right={`-${money(priced.reward)}`}
          />
        ) : null}
        {priced.totals.tax > 0 ? (
          <Row left={taxLabel} right={money(priced.totals.tax)} muted />
        ) : null}
        <Divider />
        <Row left="Total" right={money(priced.totals.total)} bold />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          <Button
            title={cart.discount ? 'Edit discount' : 'Discount'}
            icon="pricetag-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={cart.lines.length === 0}
            onPress={() => setDiscountOpen(true)}
          />
          <Button
            title="Save open"
            icon="bookmark-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={!priced.valid}
            loading={save.pending}
            onPress={park}
          />
        </View>
        <Button
          title={`Charge ${money(priced.totals.total)}`}
          size="lg"
          icon="card-outline"
          disabled={!priced.valid}
          loading={save.pending}
          onPress={charge}
        />
      </View>

      <CustomerSheet
        visible={customerOpen}
        region={settings.region}
        stampsForReward={settings.loyaltyStampsForReward}
        loyaltyEnabled={settings.loyaltyEnabled}
        onClose={() => setCustomerOpen(false)}
        onPick={(c) => {
          cart.setMeta({
            customer: {
              id: c.id,
              name: c.name,
              stamps: c.stamps,
              businessName: c.businessName,
              taxId: c.taxId,
            },
            customerName: cart.customerName || c.name,
            redeemReward: false,
          });
          setCustomerOpen(false);
        }}
      />
      <DiscountSheet
        visible={discountOpen}
        current={cart.discount}
        role={session?.staff.role}
        onClose={() => setDiscountOpen(false)}
        onApply={(discount) => {
          cart.setMeta({ discount });
          setDiscountOpen(false);
        }}
      />
      {editing && editingItem ? (
        <ItemModal
          item={editingItem}
          catalog={catalog}
          initial={{
            modifierIds: editing.modifierIds,
            quantity: editing.quantity,
            note: editing.note,
          }}
          submitLabel="Update item"
          onClose={() => setEditKey(null)}
          onSubmit={(sel) => {
            cart.updateLine(editing.key, sel);
            setEditKey(null);
          }}
        />
      ) : null}
    </View>
  );
}
