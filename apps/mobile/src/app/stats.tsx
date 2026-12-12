import type { Sport } from '@tracking/core';
import type { PeriodTotals, PersonalRecords, Totals } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Card, Chip, Empty, ListRow, SectionTitle, Segmented, StatRow, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { SPORT_INFO, SPORT_ORDER } from '../lib/sports';
import { useApp } from '../state/app';

type Metric = 'distance' | 'gain' | 'movingTime';

export default function StatsScreen() {
  const { repos, colors: c, dataVersion } = useApp();
  const f = useFormat();
  const [kind, setKind] = useState<'month' | 'year'>('month');
  const [metric, setMetric] = useState<Metric>('distance');
  const [sport, setSport] = useState<Sport | undefined>(undefined);
  const [periods, setPeriods] = useState<PeriodTotals[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [records, setRecords] = useState<PersonalRecords | null>(null);

  useEffect(() => {
    const offset = -new Date().getTimezoneOffset();
    repos.stats.byPeriod(kind, offset, sport).then((p) => setPeriods(p.slice(-12)));
    repos.stats.totals(sport).then(setTotals);
    repos.stats.records(sport).then(setRecords);
  }, [repos, kind, sport, dataVersion]);

  const fmt = (v: number) => (metric === 'distance' ? f.distance(v) : metric === 'gain' ? f.elevation(v) : f.duration(v));
  const max = Math.max(1, ...periods.map((p) => p[metric]));
  const label = (p: string) => (kind === 'year' ? p : new Date(`${p}-01T00:00:00`).toLocaleDateString([], { month: 'short' }));

  return (
    <Screen title="Statistics" subtitle="From activities saved on this phone">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chip label="All sports" selected={!sport} onPress={() => setSport(undefined)} />
        {SPORT_ORDER.map((k) => (
          <Chip key={k} label={SPORT_INFO[k].short} icon={SPORT_INFO[k].icon} selected={sport === k} onPress={() => setSport(k)} />
        ))}
      </ScrollView>
      <Card style={{ gap: spacing.md }}>
        <StatRow
          items={[
            { label: 'Activities', value: String(totals?.activities ?? 0) },
            { label: 'Distance', value: f.distance(totals?.distance ?? 0) },
            { label: 'Climb', value: f.elevation(totals?.gain ?? 0) },
            { label: 'Time', value: f.duration(totals?.movingTime ?? 0) },
          ]}
        />
      </Card>
      <Segmented options={[{ key: 'month', label: 'By month' }, { key: 'year', label: 'By year' }]} value={kind} onChange={setKind} />
      <Segmented options={[{ key: 'distance', label: 'Distance' }, { key: 'gain', label: 'Climb' }, { key: 'movingTime', label: 'Time' }]} value={metric} onChange={setMetric} />
      {periods.length === 0 ? (
        <Empty icon="bar-chart" title="Nothing to show yet" body="Finish an activity to see your totals here." />
      ) : (
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 160, gap: 6 }}>
            {periods.map((p) => (
              <View key={p.period} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <View style={{ width: '100%', height: `${Math.max(2, (p[metric] / max) * 100)}%`, backgroundColor: c.primary, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {periods.map((p) => (
              <T key={p.period} v="labelSm" tone="muted" style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>
                {label(p.period)}
              </T>
            ))}
          </View>
          {periods.slice(-3).reverse().map((p) => (
            <View key={p.period} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T>{kind === 'year' ? p.period : new Date(`${p.period}-01T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
              <T tone="muted">{`${fmt(p[metric])} • ${p.activities} ${p.activities === 1 ? 'activity' : 'activities'}`}</T>
            </View>
          ))}
        </Card>
      )}
      <SectionTitle>Personal records</SectionTitle>
      {records?.longestDistance ? <ListRow icon="straighten" title="Longest distance" subtitle={f.distance(records.longestDistance.value)} onPress={() => router.push(`/activity/${records.longestDistance!.activityId}`)} /> : null}
      {records?.mostClimbing ? <ListRow icon="trending-up" title="Most climbing" subtitle={f.elevation(records.mostClimbing.value)} onPress={() => router.push(`/activity/${records.mostClimbing!.activityId}`)} /> : null}
      {records?.longestDuration ? <ListRow icon="timer" title="Longest time moving" subtitle={f.duration(records.longestDuration.value)} onPress={() => router.push(`/activity/${records.longestDuration!.activityId}`)} /> : null}
      {records?.fastestAverage ? <ListRow icon="speed" title="Fastest average" subtitle={f.speed(records.fastestAverage.value)} onPress={() => router.push(`/activity/${records.fastestAverage!.activityId}`)} /> : null}
      {!records?.longestDistance ? <T tone="muted">No records yet.</T> : null}
    </Screen>
  );
}
