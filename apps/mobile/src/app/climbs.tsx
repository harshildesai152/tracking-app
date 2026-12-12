import { climbCategory, findClimbs, gradientBuckets } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { ElevationChart } from '../components/ElevationChart';
import { Screen } from '../components/Screen';
import { Card, Empty, Pill, SectionTitle, StatRow, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { useRouteSource } from '../lib/useRouteSource';
import { useApp } from '../state/app';

export default function ClimbsScreen() {
  const { routeId } = useLocalSearchParams<{ routeId?: string }>();
  const src = useRouteSource(routeId);
  const { colors: c } = useApp();
  const f = useFormat();
  const pts = src.coordinates;
  const hasEle = pts.some((p) => p.ele != null);
  const climbs = useMemo(() => (hasEle ? findClimbs(pts) : []), [pts, hasEle]);
  const buckets = useMemo(() => (hasEle ? gradientBuckets(pts) : null), [pts, hasEle]);

  if (!pts.length) return <Screen title="Climbs">{src.loading ? null : <Empty icon="trending-up" title="No route" body="Plan or open a route first." />}</Screen>;
  if (!hasEle)
    return (
      <Screen title="Climbs" subtitle={src.name}>
        <Empty icon="terrain" title="No elevation data" body="This route has no heights, so climbs cannot be worked out." />
      </Screen>
    );

  const totalUp = buckets ? buckets.gentle + buckets.moderate + buckets.steep : 0;
  const bar = buckets && totalUp > 0 ? ([['Gentle (under 6%)', buckets.gentle, c.primary], ['Moderate (6 to 10%)', buckets.moderate, c.tertiary], ['Steep (11% or more)', buckets.steep, c.error]] as const) : [];

  return (
    <Screen title="Climbs and gradients" subtitle={src.name}>
      <ElevationChart points={pts} height={120} />
      {bar.length ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">Uphill by steepness</T>
          <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' }}>
            {bar.map(([label, m, color]) => (m > 0 ? <View key={label} style={{ flex: m, backgroundColor: color }} /> : null))}
          </View>
          {bar.map(([label, m, color]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
              <T style={{ flex: 1 }}>{label}</T>
              <T tone="muted">{f.distance(m)}</T>
            </View>
          ))}
        </Card>
      ) : null}
      <SectionTitle>{climbs.length ? `${climbs.length} climb${climbs.length === 1 ? '' : 's'}` : 'Climbs'}</SectionTitle>
      {climbs.length === 0 ? <T tone="muted">No climbs of 40 m or more on this route.</T> : null}
      {climbs.map((cl, i) => {
        const cat = climbCategory(cl);
        return (
          <Card key={i} style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="titleMd">{`Climb ${i + 1} at ${f.distance(cl.startDistance)}`}</T>
              {cat ? <Pill label={cat === 'HC' ? 'HC' : `Cat ${cat}`} tone={cat === 'HC' || cat === '1' ? 'secondary' : 'primary'} /> : null}
            </View>
            <StatRow
              items={[
                { label: 'Length', value: f.distance(cl.endDistance - cl.startDistance) },
                { label: 'Gain', value: f.elevation(cl.gain) },
                { label: 'Average', value: `${cl.averageGrade.toFixed(1)}%` },
                { label: 'Steepest', value: `${cl.maxGrade.toFixed(0)}%` },
              ]}
            />
            <T v="bodySm" tone="muted">{`From ${f.elevation(cl.startEle)} to ${f.elevation(cl.endEle)}`}</T>
          </Card>
        );
      })}
    </Screen>
  );
}
