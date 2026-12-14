import {
  addDays,
  change,
  dailyTotals,
  dayKey,
  hourHistogram,
  lastDays,
  monthlyBuckets,
  sportShares,
  weekdayDistance,
  weeklyBuckets,
  type ActivityFact,
  type Sport,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BarChart, Donut, Heatmap, LineChart, useChartColors } from '../components/Charts';
import { Screen } from '../components/Screen';
import { Sheet, SheetRow } from '../components/Sheet';
import { Card, Chip, Empty, Icon, ListRow, SectionTitle, T } from '../components/ui';
import { clockLabel } from '../lib/activityAnalysis';
import { useFormat } from '../lib/format';
import { SPORT_INFO, SPORT_ORDER } from '../lib/sports';
import { useApp } from '../state/app';

type Range = '4w' | '12w' | '12m';
type Metric = 'distance' | 'time' | 'count' | 'gain';

const RANGE_DAYS: Record<Range, number> = { '4w': 28, '12w': 84, '12m': 365 };
const RANGE_LABEL: Record<Range, string> = { '4w': 'Last 4 weeks', '12w': 'Last 12 weeks', '12m': 'Last 12 months' };

export default function AnalyticsScreen() {
  return <AnalyticsView />;
}

/** The page itself; the Progress tab shows it with a switch on top and no back button. */
export function AnalyticsView({ top, back = true }: { top?: ReactNode; back?: boolean }) {
  const { repos, colors: c, dataVersion } = useApp();
  const f = useFormat();
  const palette = useChartColors();
  const [all, setAll] = useState<Activity[]>([]);
  const [range, setRange] = useState<Range>('12w');
  const [metric, setMetric] = useState<Metric>('distance');
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const offset = -new Date().getTimezoneOffset();
  const today = dayKey(Date.now(), offset);

  useEffect(() => {
    repos.activities.list({ limit: 10_000 }).then((list) => setAll(list.filter((a) => a.status === 'finished')));
  }, [repos, dataVersion]);

  const acts = useMemo<Activity[]>(() => (sport === 'all' ? all : all.filter((a) => a.sport === sport)), [all, sport]);
  const days = RANGE_DAYS[range];
  const from = addDays(today, -days + 1);
  const prevFrom = addDays(from, -days);
  const inRange = acts.filter((a) => dayKey(a.startedAt, offset) >= from);
  const inPrev = acts.filter((a) => {
    const k = dayKey(a.startedAt, offset);
    return k >= prevFrom && k < from;
  });
  const sum = (list: ActivityFact[], m: Metric) => list.reduce((s, a) => s + (m === 'distance' ? a.distance : m === 'time' ? a.movingTime : m === 'gain' ? a.gain : 1), 0);
  const fmt = (m: Metric) => (v: number) => (m === 'distance' ? f.distance(v) : m === 'time' ? f.duration(v) : m === 'gain' ? f.elevation(v) : `${Math.round(v)}`);

  const buckets = useMemo(
    () => (range === '12m' ? monthlyBuckets(acts, offset, today, 12) : weeklyBuckets(acts, offset, today, range === '4w' ? 4 : 12)),
    [acts, offset, today, range],
  );
  const bucketValue = (b: (typeof buckets)[number]) => (metric === 'distance' ? b.distance : metric === 'time' ? b.time : metric === 'gain' ? b.gain : b.count);
  const bucketLabel = (start: string) =>
    range === '12m' ? new Date(`${start}T12:00:00`).toLocaleDateString([], { month: 'short' }) : new Date(`${start}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

  const shares = sportShares(inRange);
  // Each sport keeps its own colour wherever it shows, in the app's fixed sport order.
  const sportColor = (s: Sport) => palette[SPORT_ORDER.indexOf(s)] ?? c.outline;
  const hours = hourHistogram(inRange, offset);
  const weekdays = weekdayDistance(inRange, offset);
  const daily = dailyTotals(acts, offset);
  const cal = lastDays(today, 7 * 20);
  const activeDays = new Set(inRange.map((a) => dayKey(a.startedAt, offset))).size;

  // Average speed of each activity in the range, oldest first, for a trend.
  const speedTrend = [...inRange].sort((a, b) => a.startedAt - b.startedAt).slice(-30);
  const longest = inRange.reduce<Activity | null>((m, a) => (!m || a.distance > m.distance ? a : m), null);
  const fastest = inRange.filter((a) => a.distance > 500).reduce<Activity | null>((m, a) => (!m || a.averageSpeed > m.averageSpeed ? a : m), null);
  const highest = inRange.reduce<Activity | null>((m, a) => (a.maxEle != null && (!m || (m.maxEle ?? -Infinity) < a.maxEle) ? a : m), null);
  const busiestHour = hours.indexOf(Math.max(...hours));
  const busiestDay = weekdays.indexOf(Math.max(...weekdays));
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  if (!all.length)
    return (
      <Screen title="Analytics" back={back}>
      {top}
        <Empty icon="insights" title="Nothing to show yet" body="Record or import an activity and your charts start here." />
      </Screen>
    );

  const kpis: Array<{ key: Metric; label: string; icon: 'straighten' | 'schedule' | 'terrain' | 'tag' }> = [
    { key: 'distance', label: 'Distance', icon: 'straighten' },
    { key: 'time', label: 'Moving time', icon: 'schedule' },
    { key: 'count', label: 'Activities', icon: 'tag' },
    { key: 'gain', label: 'Climbing', icon: 'terrain' },
  ];

  return (
    <Screen title="Analytics" subtitle="From activities saved on this phone" back={back}>
      {top}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Chip label={sport === 'all' && range === '12w' ? 'Filter' : 'Filter (on)'} icon="filter-list" selected={sport !== 'all' || range !== '12w'} onPress={() => setFilterOpen(true)} />
        <T v="bodySm" tone="muted" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
          {`${RANGE_LABEL[range]} • ${sport === 'all' ? 'All sports' : SPORT_INFO[sport].label}`}
        </T>
      </View>
      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter">
        <SheetRow title="Period">
          {(Object.keys(RANGE_LABEL) as Range[]).map((k) => (
            <Chip key={k} label={RANGE_LABEL[k]} selected={range === k} onPress={() => setRange(k)} />
          ))}
        </SheetRow>
        <SheetRow title="Sport">
          <Chip label="All sports" selected={sport === 'all'} onPress={() => setSport('all')} />
          {SPORT_ORDER.filter((s) => all.some((a) => a.sport === s)).map((s) => (
            <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} selected={sport === s} onPress={() => setSport(s)} />
          ))}
        </SheetRow>
      </Sheet>

      <View style={st.grid}>
        {kpis.map((k) => {
          const now = sum(inRange, k.key);
          const ch = change(sum(inPrev, k.key), now);
          const on = metric === k.key;
          return (
            <Pressable
              key={k.key}
              onPress={() => setMetric(k.key)}
              accessibilityRole="button"
              accessibilityLabel={`Show ${k.label} in the chart`}
              style={[st.tile, { backgroundColor: on ? c.primaryContainer : c.surfaceContainerLow, borderColor: on ? c.primary : c.outlineVariant }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={k.icon} size={16} color={on ? c.onPrimaryContainer : c.onSurfaceVariant} />
                <T v="labelMd" style={{ color: on ? c.onPrimaryContainer : c.onSurfaceVariant }}>
                  {k.label}
                </T>
              </View>
              <T v="headlineSm" style={{ color: on ? c.onPrimaryContainer : c.onSurface }}>
                {fmt(k.key)(now)}
              </T>
              <T v="labelSm" style={{ color: ch == null ? c.onSurfaceVariant : ch >= 0 ? c.primary : c.error }}>
                {ch == null ? 'Nothing in the period before' : `${ch >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(ch * 100))}% vs the period before`}
              </T>
            </Pressable>
          );
        })}
      </View>

      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">{`${kpis.find((k) => k.key === metric)!.label} per ${range === '12m' ? 'month' : 'week'}`}</T>
        <BarChart values={buckets.map(bucketValue)} labels={buckets.map((b) => bucketLabel(b.start))} format={fmt(metric)} labelEvery={range === '4w' ? 1 : 3} />
      </Card>

      <View style={st.grid}>
        <Mini label="Active days" value={`${activeDays} of ${days}`} />
        <Mini label="Per activity" value={inRange.length ? f.distance(sum(inRange, 'distance') / inRange.length) : '–'} />
        <Mini label="Average speed" value={sum(inRange, 'time') > 0 ? f.speed(sum(inRange, 'distance') / (sum(inRange, 'time') / 1000)) : '–'} />
        <Mini label="Time per activity" value={inRange.length ? clockLabel(sum(inRange, 'time') / inRange.length) : '–'} />
      </View>

      {shares.length ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">Time by sport</T>
          <Donut parts={shares.map((s) => ({ key: s.sport, label: SPORT_INFO[s.sport].label, value: s.time, color: sportColor(s.sport) }))} format={(v) => f.duration(v)} />
        </Card>
      ) : null}

      {speedTrend.length > 1 ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">Average speed, activity by activity</T>
          <LineChart
            values={speedTrend.map((a) => a.averageSpeed)}
            labels={speedTrend.map((a) => `${a.name}, ${new Date(a.startedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`)}
            format={(v) => f.speed(v)}
          />
        </Card>
      ) : null}

      {inRange.length ? (
        <>
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">When you start</T>
            <T v="bodySm" tone="muted">{`Most often around ${new Date(2000, 0, 1, busiestHour).toLocaleTimeString([], { hour: 'numeric' })}.`}</T>
            <BarChart values={hours} labels={hours.map((_, h) => (h % 6 === 0 ? new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }) : ''))} format={(v) => `${v} ${v === 1 ? 'activity' : 'activities'}`} height={100} />
          </Card>
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">Distance by weekday</T>
            <T v="bodySm" tone="muted">{`${WEEKDAYS[busiestDay]} is your biggest day.`}</T>
            <BarChart values={weekdays} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} format={(v) => f.distance(v)} height={100} />
          </Card>
        </>
      ) : null}

      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">Last 20 weeks</T>
        <Heatmap
          days={cal}
          values={cal.map((d) => daily.get(d)?.distance ?? 0)}
          format={(d, v) => `${new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? f.distance(v) : 'no activity'}`}
        />
      </Card>

      <SectionTitle>Highlights in this period</SectionTitle>
      {longest ? <ListRow icon="straighten" title={`Longest: ${f.distance(longest.distance)}`} subtitle={longest.name} onPress={() => router.push(`/activity/${longest.id}`)} /> : null}
      {fastest ? <ListRow icon="speed" title={`Fastest average: ${f.speed(fastest.averageSpeed)}`} subtitle={fastest.name} onPress={() => router.push(`/activity/${fastest.id}`)} /> : null}
      {highest && highest.maxEle != null ? <ListRow icon="landscape" title={`Highest point: ${f.elevation(highest.maxEle)}`} subtitle={highest.name} onPress={() => router.push(`/activity/${highest.id}`)} /> : null}
      <ListRow icon="emoji-events" title="Personal records and totals" subtitle="All-time bests and monthly totals" onPress={() => router.push('/stats')} />
    </Screen>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.tile, { backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}>
      <T v="labelMd" tone="muted">
        {label}
      </T>
      <T v="titleLg">{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { width: '48.5%', flexGrow: 1, gap: 4, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
});
