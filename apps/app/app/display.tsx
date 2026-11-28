import { View } from 'react-native';
import { formatOrderNumber } from '@mockpos/core';
import { usePickupBoard } from '../src/hooks/queries';
import { AppText } from '../src/ui/components';
import { colors, radius, space } from '../src/ui/theme';

function Column({
  title,
  tone,
  entries,
}: {
  title: string;
  tone: string;
  entries: { number: number; name: string }[];
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 280,
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: space.lg,
        gap: space.md,
      }}
    >
      <AppText variant="heading" style={{ color: tone, fontSize: 28 }}>
        {title}
      </AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {entries.length === 0 ? (
          <AppText variant="caption">Nothing yet</AppText>
        ) : (
          entries.map((e) => (
            <View
              key={e.number}
              style={{
                backgroundColor: tone,
                borderRadius: radius.md,
                paddingHorizontal: space.lg,
                paddingVertical: space.md,
                alignItems: 'center',
              }}
            >
              <AppText style={{ color: colors.white, fontSize: 34, fontWeight: '800' }}>
                {formatOrderNumber(e.number)}
              </AppText>
              {e.name ? (
                <AppText style={{ color: colors.white, fontSize: 16 }}>{e.name}</AppText>
              ) : null}
            </View>
          ))
        )}
      </View>
    </View>
  );
}

/** Customer-facing screen: no sign-in. Open it on a second tablet or monitor facing the counter. */
export default function CustomerDisplayScreen() {
  const board = usePickupBoard();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg, gap: space.lg }}>
      <AppText variant="title" align="center" style={{ fontSize: 34 }}>
        Order status
      </AppText>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
        <Column title="Preparing" tone={colors.warning} entries={board.data?.preparing ?? []} />
        <Column title="Ready to collect" tone={colors.success} entries={board.data?.ready ?? []} />
      </View>
      {board.isError ? (
        <AppText variant="caption" align="center" color={colors.danger}>
          Cannot reach the till. Retrying...
        </AppText>
      ) : null}
    </View>
  );
}
