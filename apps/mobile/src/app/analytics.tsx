import {
  addDays,
  change,
  fitnessSeries,
  FORM_LABEL,
  formState,
  weekSummary,
  cumulativeDistance,
  dailyTotals,
  daysBetween,
  dayKey,
  distanceHistogram,
  effortScore,
  inRange,
  lastDays,
  previousRange,
  rangeBuckets,
  recordsOf,
  sportShares,
  timeOfDaySplit,
  unitFor,
  weekdayDistance,
  type ActivityFact,
  type PeriodBucket,
  type Sport,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BarChart, CompareChart, Donut, GradientBackdrop, HBars, Heatmap, LineChart, Sparkline, useChartColors } from '../components/Charts';
import { RangeFilter } from '../components/RangeFilter';
import { Screen } from '../components/Screen';
import { Card, Chip, Empty, Icon, ListRow, SectionTitle, T, type IconName } from '../components/ui';
import { clockLabel } from '../lib/activityAnalysis';
import { useFormat } from '../lib/format';
import { bucketLabel, choiceLabel, resolveRange, shortDay, UNIT_WORD, type RangeChoice } from '../lib/ranges';
import { RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';

type Metric = 'distance' | 'time' | 'count' | 'gain';

const METRICS: Array<{ key: Metric; label: string; icon: IconName }> = [
  { key: 'distance', label: 'Distance', icon: 'straighten' },
  { key: 'time', label: 'Moving time', icon: 'schedule' },
  { key: 'count', label: 'Activities', icon: 'tag' },
  { key: 'gain', label: 'Climbing', icon: 'terrain' },
];
const DEFAULT: RangeChoice = { preset: 'last90' };
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PARTS_OF_DAY = ['Morning, 5 to 12', 'Afternoon, 12 to 5', 'Evening, 5 to 9', 'Night'];
const BAND_EDGES = [5_000, 10_000, 20_000, 40_000];

export default function AnalyticsScreen() {
  return <AnalyticsView />;
}

/** The page itself; the Progress tab shows it with a switch on top and no back button. */
export function AnalyticsView({ top, back = true }: { top?: ReactNode; back?: boolean }) {
  const { repos, colors: c, dataVersion } = useApp();
  const f = useFormat();
  const palette = useChartColors();
  const [all, setAll] = useState<Activity[]>([]);
  const [choice, setChoice] = useState<RangeChoice>(DEFAULT);
  const [metric, setMetric] = useState<Metric>('distance');
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const offset = -new Date().getTimezoneOffset();
  const today = dayKey(Date.now(), offset);

  useEffect(() => {
    repos.activities.list({ limit: 10_000 }).then((list) => setAll(list.filter((a) => a.status === 'finished')));
  }, [repos, dataVersion]);

  const first = useMemo(() => all.reduce<string | undefined>((m, a) => {
    const k = dayKey(a.startedAt, offset);
    return !m || k < m ? k : m;
  }, undefined), [all, offset]);
  const acts = useMemo<Activity[]>(() => (sport === 'all' ? all : all.filter((a) => a.sport === sport)), [all, sport]);
  const range = resolveRange(choice, today, first);
  const prev = previousRange(range);
  const unit = unitFor(range);
  const nDays = daysBetween(range.from, range.to) + 1;
  const now = useMemo(() => inRange(acts, range, offset), [acts, range.from, range.to, offset]);
  const before = useMemo(() => inRange(acts, prev, offset), [acts, prev.from, prev.to, offset]);
  const buckets = useMemo(() => rangeBuckets(acts, range, offset, unit), [acts, range.from, range.to, offset, unit]);

  const sum = (list: readonly ActivityFact[], m: Metric) => list.reduce((s, a) => s + (m === 'distance' ? a.distance : m === 'time' ? a.movingTime : m === 'gain' ? a.gain : 1), 0);
  const fmt = (m: Metric) => (v: number) => (m === 'distance' ? f.distance(v) : m === 'time' ? f.duration(v) : m === 'gain' ? f.elevation(v) : `${Math.round(v)}`);
  const pick = (b: PeriodBucket, m: Metric) => (m === 'distance' ? b.distance : m === 'time' ? b.time : m === 'gain' ? b.gain : b.count);
  const filtered = !('preset' in choice) || choice.preset !== 'last90' || sport !== 'all';
  const prevLabel = `${shortDay(prev.from)} to ${shortDay(prev.to)}`;
  // Each sport keeps its own colour wherever it shows, in the app's fixed sport order.
  const sportColor = (s: Sport) => palette[RECORD_SPORTS.indexOf(s)] ?? c.outline;

  if (!all.length)
    return (
      <Screen title="Analytics" back={back}>
        {top}
        <Empty icon="insights" title="Nothing to show yet" body="Record or import an activity and your charts start here." />
      </Screen>
    );

  const total = sum(now, metric);
  const ch = change(sum(before, metric), total);
  const meta = METRICS.find((m) => m.key === metric)!;
  const activeDays = new Set(now.map((a) => dayKey(a.startedAt, offset))).size;
  const shares = sportShares(now);
  const parts = timeOfDaySplit(now, offset);
  const weekdays = weekdayDistance(now, offset);
  const bands = distanceHistogram(now, BAND_EDGES);
  const rec = recordsOf(now);
  const speedTrend = [...now].filter((a) => a.distance > 500).sort((a, b) => a.startedAt - b.startedAt).slice(-30);
  const busiestDay = weekdays.indexOf(Math.max(...weekdays));
  const busiestPart = parts.indexOf(Math.max(...parts));
  const daily = dailyTotals(acts, offset);
  const heat = lastDays(today, 7 * 20);
  const cumNow = nDays <= 400 ? cumulativeDistance(acts, range, offset) : [];
  const cumBefore = nDays <= 400 ? cumulativeDistance(acts, prev, offset) : [];
  const cumNowShown = range.to === today ? cumNow.slice(0, daysBetween(range.from, today) + 1) : cumNow;
  const distTime = sum(now, 'time');
  // The trend starts a week before the first activity in the period, so a short history isn't a long flat line.
  const firstLoad = now.filter((a) => effortScore(a) > 0).reduce<string | null>((m, a) => {
    const k = dayKey(a.startedAt, offset);
    return !m || k < m ? k : m;
  }, null);
  let fitFrom = nDays > 365 ? addDays(range.to, -364) : range.from;
  if (firstLoad && addDays(firstLoad, -7) > fitFrom) fitFrom = addDays(firstLoad, -7);
  if (daysBetween(fitFrom, range.to) < 13) fitFrom = addDays(range.to, -13);
  const fit = fitnessSeries(acts, offset, fitFrom, range.to);
  const perWeek = (v: number) => (v * 7 >= 10 ? String(Math.round(v * 7)) : (v * 7).toFixed(1));
  // A trend line only says something with at least three buckets that have activities in them.
  const trend = (vals: number[]) => (vals.filter((v) => v > 0).length >= 3 ? vals : null);
  const fitLast = fit[fit.length - 1];
  const form = fitLast ? formState(fitLast) : 'resting';
  const week = weekSummary(acts, offset, today);
  const periodWords = 'preset' in choice ? choiceLabel(choice).toLowerCase() : choiceLabel(choice);

  return (
    <Screen title="Analytics" subtitle="From activities saved on this phone" back={back}>
      {top}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Chip label={filtered ? 'Filter (on)' : 'Filter'} icon="filter-list" selected={filtered} onPress={() => setFilterOpen(true)} />
        <T v="bodySm" tone="muted" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
          {`${choiceLabel(choice)} • ${sport === 'all' ? 'All sports' : SPORT_INFO[sport].label}`}
        </T>
      </View>
      <RangeFilter
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        choice={choice}
        onChoice={setChoice}
        sport={sport}
        onSport={setSport}
        sports={RECORD_SPORTS.filter((s) => all.some((a) => a.sport === s))}
        today={today}
        first={first}
      />

      <View style={[st.hero, { borderRadius: radii.xl }]}>
        <GradientBackdrop color={c.primary} radius={radii.xl} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={meta.icon} size={18} color={c.onPrimary} />
          <T v="labelLg" style={{ color: c.onPrimary, flex: 1 }} numberOfLines={1}>{`${meta.label}, ${periodWords}`}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md }}>
          <T v="displayLg" style={{ color: c.onPrimary, flexShrink: 1 }} numberOfLines={1}>
            {fmt(metric)(total)}
          </T>
          {trend(buckets.map((b) => pick(b, metric))) ? <Sparkline values={buckets.map((b) => pick(b, metric))} color={c.onPrimary} width={96} height={34} /> : null}
        </View>
        {ch == null ? (
          <T v="bodySm" style={{ color: c.onPrimary, opacity: 0.9 }}>
            {`Nothing in the ${nDays} ${nDays === 1 ? 'day' : 'days'} before to compare with.`}
          </T>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={[st.pill, { backgroundColor: c.surfaceContainerLowest }]}>
              <T v="labelMd" style={{ color: ch >= 0 ? c.primary : c.error }}>
                {`${ch >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(ch * 100))}%`}
              </T>
            </View>
            <T v="bodySm" style={{ color: c.onPrimary, flex: 1 }} numberOfLines={2}>
              {`against ${fmt(metric)(sum(before, metric))} from ${prevLabel}`}
            </T>
          </View>
        )}
      </View>

      <View style={st.grid}>
        {METRICS.map((k) => {
          const v = sum(now, k.key);
          const kc = change(sum(before, k.key), v);
          const on = metric === k.key;
          return (
            <Pressable
              key={k.key}
              onPress={() => setMetric(k.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Show ${k.label} in the charts`}
              style={[st.tile, { backgroundColor: on ? c.primaryContainer : c.surfaceContainerLow, borderColor: on ? c.primary : c.outlineVariant }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={k.icon} size={16} color={on ? c.onPrimaryContainer : c.onSurfaceVariant} />
                <T v="labelMd" style={{ color: on ? c.onPrimaryContainer : c.onSurfaceVariant, flex: 1 }} numberOfLines={1}>
                  {k.label}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <T v="headlineSm" style={{ color: on ? c.onPrimaryContainer : c.onSurface, flexShrink: 1 }} numberOfLines={1}>
                  {fmt(k.key)(v)}
                </T>
                {trend(buckets.map((b) => pick(b, k.key))) ? <Sparkline values={buckets.map((b) => pick(b, k.key))} color={on ? c.onPrimaryContainer : c.primary} width={52} height={22} /> : null}
              </View>
              {kc != null ? (
                <T v="labelSm" style={{ color: on ? c.onPrimaryContainer : kc >= 0 ? c.primary : c.error }}>
                  {`${kc >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(kc * 100))}% vs before`}
                </T>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <SectionTitle>This week</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row' }}>
          <T v="labelMd" tone="muted" style={{ flex: 1.3 }}>{`From Monday ${shortDay(week.thisWeek.start)}`}</T>
          <T v="labelMd" tone="muted" style={{ flex: 1, textAlign: 'right' }}>This week</T>
          <T v="labelMd" tone="muted" style={{ flex: 1, textAlign: 'right' }}>Last week</T>
        </View>
        {[
          { label: 'Activities', now: week.thisWeek.count, before: week.lastWeek.count, text: (v: number) => String(v) },
          { label: 'Active days', now: week.thisWeek.activeDays, before: week.lastWeek.activeDays, text: (v: number) => String(v) },
          { label: 'Distance', now: week.thisWeek.distance, before: week.lastWeek.distance, text: (v: number) => f.distance(v) },
          { label: 'Moving time', now: week.thisWeek.time, before: week.lastWeek.time, text: (v: number) => f.duration(v) },
          { label: 'Climbing', now: week.thisWeek.gain, before: week.lastWeek.gain, text: (v: number) => f.elevation(v) },
          { label: 'Effort points', now: week.thisWeek.effort, before: week.lastWeek.effort, text: (v: number) => String(Math.round(v)) },
        ].map((row) => (
          <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 2 }}>
            <T v="bodyMd" style={{ flex: 1.3 }}>
              {row.label}
            </T>
            <T v="titleMd" style={{ flex: 1, textAlign: 'right', color: row.now > row.before ? c.primary : c.onSurface }}>
              {row.text(row.now)}
            </T>
            <T v="bodyMd" tone="muted" style={{ flex: 1, textAlign: 'right' }}>
              {row.text(row.before)}
            </T>
          </View>
        ))}
        <T v="bodySm" tone="muted">
          {week.lastWeek.count === 0
            ? 'Nothing recorded last week to compare with.'
            : week.lastWeek.effort === 0
              ? 'Last week was all driving or riding a motorbike, which adds no effort points.'
              : week.thisWeek.effort >= week.lastWeek.effort
                ? 'You have already matched last week’s effort.'
                : `${Math.max(1, Math.round(week.lastWeek.effort - week.thisWeek.effort))} effort points to go to match last week.`}
        </T>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
          <T v="titleMd" style={{ flex: 1 }}>
            Fitness and fatigue
          </T>
          <View style={[st.pill, { backgroundColor: form === 'tired' ? c.errorContainer : c.primaryContainer }]}>
            <T v="labelMd" style={{ color: form === 'tired' ? c.onErrorContainer : c.onPrimaryContainer }}>
              {FORM_LABEL[form].title}
            </T>
          </View>
        </View>
        <T v="bodySm" tone="muted">
          {FORM_LABEL[form].detail}
        </T>
        {fit.filter((d) => d.load > 0).length >= 3 ? (
          <CompareChart
            now={fit.map((d) => d.fitness)}
            before={fit.map((d) => d.fatigue)}
            labels={fit.map((d) => shortDay(d.day))}
            format={perWeek}
            height={120}
            nowLabel="Fitness"
            beforeLabel="Fatigue"
            color={palette[0]}
            beforeColor={palette[1]}
            beforeDashed={false}
          />
        ) : null}
        {fitLast ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {[
              { label: 'Fitness', value: perWeek(fitLast.fitness), color: palette[0] },
              { label: 'Fatigue', value: perWeek(fitLast.fatigue), color: palette[1] },
              { label: 'Form', value: `${fitLast.form >= 0 ? '+' : '−'}${perWeek(Math.abs(fitLast.form))}`, color: c.onSurfaceVariant },
            ].map((x) => (
              <View key={x.label} style={[st.small, { backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: x.color }} />
                  <T v="labelMd" tone="muted">
                    {x.label}
                  </T>
                </View>
                <T v="titleLg">{x.value}</T>
              </View>
            ))}
          </View>
        ) : null}
        <T v="bodySm" tone="muted">
          {`Effort points are kilometres plus 1 for every 100 m of climbing (a quarter per kilometre on a bike). Fitness is your usual weekly effort over about 6 weeks, fatigue is roughly your effort in the last week, and form is fitness minus fatigue.${sport === 'all' ? '' : ` Only ${SPORT_INFO[sport].label.toLowerCase()} counts while that sport is chosen in Filter.`}`}
        </T>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">{`${meta.label} per ${UNIT_WORD[unit]}`}</T>
        <BarChart
          values={buckets.map((b) => pick(b, metric))}
          labels={buckets.map((b) => bucketLabel(b.start, unit))}
          format={fmt(metric)}
          labelEvery={Math.max(1, Math.ceil(buckets.length / 6))}
          average
        />
      </Card>

      {cumNow.length > 1 ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">Distance building up, against the period before</T>
          <CompareChart
            now={cumNowShown}
            before={cumBefore}
            labels={cumNow.map((_, i) => `Day ${i + 1} of ${cumNow.length}`)}
            format={(v) => f.distance(v)}
            nowLabel="This period"
            beforeLabel="Before"
          />
        </Card>
      ) : null}

      <SectionTitle>Consistency</SectionTitle>
      <View style={st.grid}>
        <Mini icon="event-available" label="Active days" value={`${activeDays} of ${nDays}`} />
        <Mini icon="straighten" label="Per activity" value={now.length ? f.distance(sum(now, 'distance') / now.length) : '–'} />
        <Mini icon="speed" label="Average speed" value={distTime > 0 ? f.speed(sum(now, 'distance') / (distTime / 1000)) : '–'} />
        <Mini icon="timer" label="Time per activity" value={now.length ? clockLabel(distTime / now.length) : '–'} />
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
            labels={speedTrend.map((a) => `${a.name}, ${shortDay(dayKey(a.startedAt, offset))}`)}
            format={(v) => f.speed(v)}
          />
        </Card>
      ) : null}

      {now.length ? (
        <>
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">When you go out</T>
            <T v="bodySm" tone="muted">{`Mostly in the ${PARTS_OF_DAY[busiestPart]!.split(',')[0]!.toLowerCase()}.`}</T>
            <HBars
              rows={parts.map((n, i) => ({ key: String(i), label: PARTS_OF_DAY[i]!, value: n, text: `${n} ${n === 1 ? 'activity' : 'activities'}` }))}
            />
          </Card>
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">Distance by weekday</T>
            <T v="bodySm" tone="muted">{`${WEEKDAYS[busiestDay]} is your biggest day.`}</T>
            <BarChart values={weekdays} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} format={(v) => f.distance(v)} height={110} average />
          </Card>
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">How far you usually go</T>
            <HBars
              color={c.tertiary}
              rows={bands.map((n, i) => ({
                key: String(i),
                label: i === 0 ? `Under ${f.distance(BAND_EDGES[0]!)}` : i === BAND_EDGES.length ? `${f.distance(BAND_EDGES[i - 1]!)} or more` : `${f.distance(BAND_EDGES[i - 1]!)} to ${f.distance(BAND_EDGES[i]!)}`,
                value: n,
                text: `${n} ${n === 1 ? 'activity' : 'activities'}`,
              }))}
            />
          </Card>
        </>
      ) : (
        <Card>
          <T tone="muted">{`No activities in ${periodWords}. Try a longer period in Filter.`}</T>
        </Card>
      )}

      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">Last 20 weeks</T>
        <Heatmap
          days={heat}
          values={heat.map((d) => daily.get(d)?.distance ?? 0)}
          format={(d, v) => `${new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? f.distance(v) : 'no activity'}`}
        />
      </Card>

      <SectionTitle>Bests in this period</SectionTitle>
      {rec.longest ? <ListRow icon="straighten" title={`Longest: ${f.distance(rec.longest.distance)}`} subtitle={rec.longest.name} onPress={() => router.push(`/activity/${rec.longest!.id}`)} /> : null}
      {rec.fastest ? <ListRow icon="speed" title={`Fastest average: ${f.speed(rec.fastest.averageSpeed)}`} subtitle={rec.fastest.name} onPress={() => router.push(`/activity/${rec.fastest!.id}`)} /> : null}
      {rec.mostClimb ? <ListRow icon="terrain" title={`Most climbing: ${f.elevation(rec.mostClimb.gain)}`} subtitle={rec.mostClimb.name} onPress={() => router.push(`/activity/${rec.mostClimb!.id}`)} /> : null}
      {rec.longestTime ? <ListRow icon="timer" title={`Longest time moving: ${f.duration(rec.longestTime.movingTime)}`} subtitle={rec.longestTime.name} onPress={() => router.push(`/activity/${rec.longestTime!.id}`)} /> : null}
      <ListRow icon="emoji-events" title="Statistics and all-time records" subtitle="Totals for any dates you pick" onPress={() => router.push('/stats')} />
    </Screen>
  );
}

function Mini({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.tile, { backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={icon} size={16} color={c.onSurfaceVariant} />
        <T v="labelMd" tone="muted">
          {label}
        </T>
      </View>
      <T v="titleLg">{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { width: '48.5%', flexGrow: 1, gap: 4, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  hero: { padding: spacing.lg, gap: spacing.sm, overflow: 'hidden' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  small: { flex: 1, gap: 2, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.md, borderWidth: 1 },
});
