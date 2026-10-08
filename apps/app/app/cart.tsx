import { View } from 'react-native';
import { useCatalog, useSettings } from '../src/hooks/queries';
import { CartPanel } from '../src/features/register/CartPanel';
import { QueryBoundary } from '../src/ui/QueryBoundary';

/** Phone-only full-screen view of the current order (tablet/desktop show it beside the menu). */
export default function CartScreen() {
  const catalog = useCatalog();
  const settings = useSettings();
  return (
    <QueryBoundary query={catalog}>
      {(c) => (
        <QueryBoundary query={settings}>
          {(s) => (
            <View style={{ flex: 1 }}>
              <CartPanel catalog={c} settings={s} />
            </View>
          )}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}
