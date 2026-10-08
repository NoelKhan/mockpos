import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { can, type MenuItem } from '@mockpos/core';
import { CartPanel } from '../../src/features/register/CartPanel';
import { ItemGrid } from '../../src/features/register/ItemGrid';
import { ItemModal } from '../../src/features/register/ItemModal';
import { useCatalog, useFormat, useSettings } from '../../src/hooks/queries';
import { RAIL_WIDTH, useLayout } from '../../src/hooks/useLayout';
import { usePos } from '../../src/services/pos';
import { priceCart, useCart } from '../../src/state/cart';
import { AppText } from '../../src/ui/components';
import { QueryBoundary } from '../../src/ui/QueryBoundary';
import { colors, radius, space } from '../../src/ui/theme';

const CART_WIDTH = 380;

export default function RegisterScreen() {
  const { session } = usePos();
  const router = useRouter();
  const { isWide, width } = useLayout();
  const { money } = useFormat();
  const catalogQuery = useCatalog();
  const settingsQuery = useSettings();
  const cart = useCart();
  const [picked, setPicked] = useState<MenuItem | null>(null);

  // Baristas don't ring up sales; send them to the bar queue.
  if (session && !can(session.staff.role, 'sale')) return <Redirect href="/bar" />;

  return (
    <QueryBoundary query={catalogQuery}>
      {(catalog) => (
        <QueryBoundary query={settingsQuery}>
          {(settings) => {
            const priced = priceCart(cart, catalog, settings);
            const gridWidth = isWide ? width - RAIL_WIDTH - CART_WIDTH : width;
            const columns = Math.max(2, Math.floor(gridWidth / 150));
            const onPick = (item: MenuItem) => {
              if (item.modifierGroupIds.length === 0)
                cart.addLine({ itemId: item.id, quantity: 1, modifierIds: [], note: '' });
              else setPicked(item);
            };
            return (
              <View style={{ flex: 1, flexDirection: 'row' }}>
                <View style={{ flex: 1 }}>
                  <ItemGrid
                    catalog={catalog}
                    columns={columns}
                    onPick={onPick}
                    bottomInset={!isWide && cart.lines.length > 0 ? 72 : 0}
                  />
                  {!isWide && cart.lines.length > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push('/cart')}
                      style={{
                        position: 'absolute',
                        left: space.md,
                        right: space.md,
                        bottom: space.md,
                        backgroundColor: colors.primary,
                        borderRadius: radius.lg,
                        padding: space.lg,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                      }}
                    >
                      <AppText bold color={colors.white}>
                        View order · {priced.itemCount} item{priced.itemCount === 1 ? '' : 's'}
                      </AppText>
                      <AppText bold color={colors.white}>
                        {money(priced.totals.total)}
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
                {isWide ? (
                  <View
                    style={{
                      width: CART_WIDTH,
                      borderLeftWidth: 1,
                      borderLeftColor: colors.border,
                    }}
                  >
                    <CartPanel catalog={catalog} settings={settings} />
                  </View>
                ) : null}
                <ItemModal
                  item={picked}
                  catalog={catalog}
                  onClose={() => setPicked(null)}
                  onSubmit={(sel) => {
                    if (picked) cart.addLine({ itemId: picked.id, ...sel });
                    setPicked(null);
                  }}
                />
              </View>
            );
          }}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}
