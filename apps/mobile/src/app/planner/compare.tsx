import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { View } from 'react-native';
import { ElevationChart } from '../../components/ElevationChart';
import { Screen } from '../../components/Screen';
import { Button, Card, Empty, Pill, StatRow, T } from '../../components/ui';
import { DIFFICULTY_LABEL, useFormat } from '../../lib/format';
import { usePlanner } from '../../state/planner';

export default function CompareScreen() {
  const p = usePlanner();
  const f = useFormat();
  if (p.routes.length < 2) {
    return (
      <Screen title="Compare routes">
        <Empty icon="compare-arrows" title="Only one option" body="Alternatives are offered for routes with just a start and an end. Remove extra stops to see other options." />
      </Screen>
    );
  }
  const fastest = p.routes.reduce((a, b, i) => (b.duration < (p.routes[a]?.duration ?? Infinity) ? i : a), 0);
  const flattest = p.routes.reduce((a, b, i) => (b.gain < (p.routes[a]?.gain ?? Infinity) ? i : a), 0);
  return (
    <Screen title="Compare routes">
      {p.routes.map((r, i) => {
        const tags = [i === fastest ? 'Fastest' : null, i === flattest ? 'Least climbing' : null].filter(Boolean) as string[];
        const top = r.surfaces[0];
        return (
          <Card key={i} style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="headlineSm">Option {String.fromCharCode(65 + i)}</T>
              <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                {tags.map((t) => (
                  <Pill key={t} label={t} tone="primary" />
                ))}
              </View>
            </View>
            <T v="bodySm" tone="muted">
              {DIFFICULTY_LABEL[r.difficulty]}
              {top ? ` • Mostly ${top.label.toLowerCase()} (${Math.round(top.percent)}%)` : ''}
            </T>
            <StatRow
              items={[
                { label: 'Distance', value: f.distance(r.distance) },
                { label: 'Climb', value: f.elevation(r.gain) },
                { label: 'Est. time', value: f.duration(r.duration) },
              ]}
            />
            <ElevationChart points={r.coordinates} height={72} />
            <Button
              label={i === p.selected ? 'Selected' : `Choose ${String.fromCharCode(65 + i)}`}
              kind={i === p.selected ? 'tonal' : 'primary'}
              onPress={() => {
                p.select(i);
                router.back();
              }}
            />
          </Card>
        );
      })}
    </Screen>
  );
}
