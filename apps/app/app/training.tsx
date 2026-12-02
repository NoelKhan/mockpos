import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useCatalog } from '../src/hooks/queries';
import {
  availableScenarios,
  scoreOrder,
  type Scenario,
  type ScoreResult,
} from '../src/features/training/scenarios';
import { bestByScenario, hydrateTraining, useTraining } from '../src/features/training/store';
import { usePos } from '../src/services/pos';
import { AppText, Badge, Button, Card, EmptyState } from '../src/ui/components';
import { useFeedback } from '../src/ui/feedback';
import { QueryBoundary } from '../src/ui/QueryBoundary';
import { Sheet } from '../src/ui/Sheet';
import { colors, space } from '../src/ui/theme';

function Stars({ count }: { count: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`${count} of 3 stars`}>
      {[1, 2, 3].map((n) => (
        <Ionicons
          key={n}
          name={n <= count ? 'star' : 'star-outline'}
          size={18}
          color={n <= count ? colors.warning : colors.textMuted}
        />
      ))}
    </View>
  );
}

const TONE = { Beginner: 'success', Intermediate: 'warning', Advanced: 'danger' } as const;

export default function TrainingScreen() {
  const router = useRouter();
  const { api, session } = usePos();
  const { toast, toastError } = useFeedback();
  const catalog = useCatalog();
  const { active, history, start, cancel, finish, clear } = useTraining();
  const [result, setResult] = useState<{
    scenario: Scenario;
    score: ScoreResult;
    seconds: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    void hydrateTraining();
  }, []);

  const check = async (scenario: Scenario, startedAt: string) => {
    setChecking(true);
    try {
      const orders = await api.listOrders({ limit: 50 });
      const mine = orders
        .filter(
          (o) =>
            o.createdAt >= startedAt &&
            o.status !== 'void' &&
            (!session || o.staffId === session.staff.id),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!mine) {
        toast('Ring up the order on the Register tab first', 'error');
        return;
      }
      const seconds = Math.max(
        1,
        Math.round(
          ((mine.paidAt ? Date.parse(mine.paidAt) : Date.now()) - Date.parse(startedAt)) / 1000,
        ),
      );
      const score = scoreOrder(scenario, mine, seconds);
      finish({
        scenarioId: scenario.id,
        orderNumber: mine.number,
        score: score.score,
        stars: score.stars,
        seconds,
        fast: score.fast,
        at: new Date().toISOString(),
      });
      setResult({ scenario, score, seconds });
    } catch (err) {
      toastError(err);
    } finally {
      setChecking(false);
    }
  };

  const activeScenario = active
    ? availableScenarios(catalog.data ?? { categories: [], items: [], modifierGroups: [] }).find(
        (s) => s.id === active.scenarioId,
      )
    : undefined;
  const best = bestByScenario(history);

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
      <AppText variant="caption">
        A customer asks for something. Ring it up exactly as asked, take payment, then check your
        order. Stars: 90+ for three, 70+ for two, 50+ for one.
      </AppText>

      {active && activeScenario ? (
        <Card style={{ gap: space.sm, borderColor: colors.primary, borderWidth: 2 }}>
          <AppText variant="label">Customer says</AppText>
          <AppText variant="heading">&ldquo;{activeScenario.brief}&rdquo;</AppText>
          <AppText variant="caption">
            Use the Register tab, pay the order, then come back here. Aim for under{' '}
            {activeScenario.targetSeconds} seconds.
          </AppText>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button
              title="Open register"
              icon="cart-outline"
              variant="secondary"
              onPress={() => router.dismissTo('/')}
            />
            <Button
              title="Check my order"
              icon="checkmark-circle-outline"
              loading={checking}
              onPress={() => void check(activeScenario, active.startedAt)}
            />
            <Button title="Cancel" variant="ghost" onPress={cancel} />
          </View>
        </Card>
      ) : null}

      <QueryBoundary query={catalog}>
        {(c) => {
          const scenarios = availableScenarios(c);
          return scenarios.length === 0 ? (
            <EmptyState
              icon="school-outline"
              title="No scenarios fit this menu"
              message="Scenarios use the sample menu. Reset the demo data to restore it."
            />
          ) : (
            scenarios.map((s) => {
              const b = best[s.id];
              return (
                <Card key={s.id} style={{ gap: space.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <AppText bold style={{ flex: 1 }}>
                      {s.title}
                    </AppText>
                    <Badge label={s.level} tone={TONE[s.level]} />
                  </View>
                  <AppText variant="caption">&ldquo;{s.brief}&rdquo;</AppText>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    {b ? (
                      <>
                        <Stars count={b.stars} />
                        <AppText variant="caption">
                          Best {b.score}% in {b.seconds}s
                        </AppText>
                      </>
                    ) : (
                      <AppText variant="caption">Not attempted</AppText>
                    )}
                    <View style={{ flex: 1 }} />
                    <Button
                      size="sm"
                      title={active?.scenarioId === s.id ? 'Restart' : b ? 'Try again' : 'Start'}
                      variant="secondary"
                      onPress={() => start(s.id)}
                    />
                  </View>
                </Card>
              );
            })
          );
        }}
      </QueryBoundary>

      {history.length > 0 ? (
        <Button title="Clear training history" variant="ghost" size="sm" onPress={clear} />
      ) : null}

      <Sheet
        visible={!!result}
        onClose={() => setResult(null)}
        title={result ? `${result.scenario.title}: ${result.score.score}%` : 'Result'}
        large
      >
        {result ? (
          <View style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Stars count={result.score.stars} />
              <Badge
                label={`${result.seconds}s${result.score.fast ? ' - fast' : ''}`}
                tone={result.score.fast ? 'success' : 'neutral'}
              />
            </View>
            {result.score.checks.map((c, i) => (
              <View key={`${c.label}-${i}`} style={{ flexDirection: 'row', gap: space.sm }}>
                <Ionicons
                  name={c.ok ? 'checkmark-circle' : 'close-circle'}
                  size={22}
                  color={c.ok ? colors.success : colors.danger}
                />
                <View style={{ flex: 1 }}>
                  <AppText bold>{c.label}</AppText>
                  {!c.ok && c.detail ? <AppText variant="caption">{c.detail}</AppText> : null}
                </View>
              </View>
            ))}
            <Card style={{ backgroundColor: colors.surfaceAlt }}>
              <AppText variant="label">Lesson</AppText>
              <AppText>{result.scenario.lesson}</AppText>
            </Card>
          </View>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}
