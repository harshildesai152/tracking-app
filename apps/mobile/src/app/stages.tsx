import { lineLength, summarizeElevation, estimateDuration, type TrackPoint } from '@tracking/core';
import { FITNESS_SPEED_FACTOR } from '@tracking/db';
import { splitIntoStages } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { ElevationChart } from '../components/ElevationChart';
import { Screen } from '../components/Screen';
import { Button, Card, Chip, Empty, StatRow, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { routeFromLine } from '../lib/importLine';
import { useRouteSource } from '../lib/useRouteSource';
import { useApp } from '../state/app';

export default function StagesScreen() {
  const { routeId } = useLocalSearchParams<{ routeId?: string }>();
  const src = useRouteSource(routeId);
  const { repos, settings, dataChanged } = useApp();
  const f = useFormat();
  const [days, setDays] = useState(2);
  const [saving, setSaving] = useState(false);
  const pts = src.coordinates;
  const factor = FITNESS_SPEED_FACTOR[settings.fitnessLevel];

  const stages = useMemo(() => {
    const cuts = splitIntoStages(pts, days);
    const out: Array<{ points: TrackPoint[]; distance: number; gain: number; loss: number; duration: number }> = [];
    for (let i = 1; i < cuts.length; i++) {
      const slice = pts.slice(cuts[i - 1], (cuts[i] ?? 0) + 1);
      const e = summarizeElevation(slice);
      const distance = lineLength(slice);
      out.push({ points: slice, distance, gain: e.gain, loss: e.loss, duration: estimateDuration(src.sport, distance, e.gain, e.loss) / factor });
    }
    return out;
  }, [pts, days, src.sport, factor]);

  if (pts.length < 3) return <Screen title="Multi-day tour">{src.loading ? null : <Empty icon="calendar-month" title="No route" body="Plan or open a route first." />}</Screen>;

  const save = async () => {
    setSaving(true);
    try {
      const col = await repos.collections.create(`${src.name} in ${days} days`);
      for (let i = 0; i < stages.length; i++) {
        const r = await routeFromLine(stages[i]!.points, { name: `${src.name}: day ${i + 1}`, sport: src.sport, source: 'planned', lookUpElevation: false, speedFactor: factor });
        const id = await repos.routes.create(r);
        await repos.collections.addItem(col, 'route', id);
      }
      dataChanged();
      router.replace(`/collection/${col}`);
    } catch (e) {
      Alert.alert('Stages not saved', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="Multi-day tour" subtitle={src.name} footer={<Button label={`Save ${days} stages as a collection`} icon="folder-open" onPress={save} loading={saving} />}>
      <T v="titleMd">How many days?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {[2, 3, 4, 5, 6, 7].map((d) => (
          <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />
        ))}
      </View>
      <T v="bodySm" tone="muted">Stages are split by effort, so a hilly day is shorter than a flat one.</T>
      {stages.map((s, i) => (
        <Card key={i} style={{ gap: spacing.sm }}>
          <T v="titleMd">{`Day ${i + 1}`}</T>
          <StatRow
            items={[
              { label: 'Distance', value: f.distance(s.distance) },
              { label: 'Climb', value: f.elevation(s.gain) },
              { label: 'Est. time', value: f.duration(s.duration) },
            ]}
          />
          <ElevationChart points={s.points} height={56} />
        </Card>
      ))}
    </Screen>
  );
}
