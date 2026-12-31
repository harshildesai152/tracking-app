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
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { InfoTip } from '../components/InfoTip';
import { BarChart, CompareChart, Donut, GradientBackdrop, HBars, Heatmap, Histogram, LineChart, Sparkline, useChartColors } from '../components/Charts';
import { RangeFilter } from '../components/RangeFilter';
import { Screen } from '../components/Screen';
import { Button, Card, Chip, Empty, Icon, ListRow, T, type IconName } from '../components/ui';
import { clockLabel } from '../lib/activityAnalysis';
import { useFormat } from '../lib/format';
import { bucketLabel, choiceLabel, resolveRange, shortDay, UNIT_WORD, type RangeChoice } from '../lib/ranges';
import { inMode, MODE_INFO, RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';
import { animateNext } from '../components/motion';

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
  const { repos, colors: c, dataVersion, settings } = useApp();
  const mode = settings.trackMode;
  const f = useFormat();
  const palette = useChartColors();
  const [everything, setAll] = useState<Activity[]>([]);
  // Only the side of the Fitness or Travel switch that is on.
  const all = useMemo(() => everything.filter((a) => inMode(a.sport, mode)), [everything, mode]);
  const [choice, setChoice] = useState<RangeChoice>(DEFAULT);
  const [metric, setMetric] = useState<Metric>('distance');
  const [sport, setSport] = useState<Sport | 'all'>('all');
  useEffect(() => {
    if (sport !== 'all' && !inMode(sport, mode)) setSport('all');
  }, [mode, sport]);
  const [filterOpen, setFilterOpen] = useState(false);
  // Build 104: fitness and habit charts wait behind one button, so the page stays short.
  const [more, setMore] = useState(false);
  const [heroWidth, setHeroWidth] = useState(0);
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
        {everything.length && mode !== 'all' ? (
          <Empty
            icon={MODE_INFO[mode].icon}
            title={`No ${MODE_INFO[mode].label.toLowerCase()} activities yet`}
            body={`Charts for your ${MODE_INFO[mode].empty} start here once you record one.`}
            action={<Button label="Change app mode" compact onPress={() => router.push('/settings')} />}
          />
        ) : (
          <Empty icon="insights" title="Nothing to show yet" body="Record or import an activity and your charts start here." />
        )}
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
  // Short labels for the columns: the number on top, the unit under it (build 78).
  const num = (m: number) => f.distance(m).split(' ')[0]!.replace(/\.0$/, '');
  const unitWord = f.distance(BAND_EDGES[0]!).split(' ')[1] ?? '';
  const bandRows = bands.map((n, i) => ({
    key: String(i),
    top: i === 0 ? `< ${num(BAND_EDGES[0]!)}` : i === BAND_EDGES.length ? `${num(BAND_EDGES[i - 1]!)}+` : `${num(BAND_EDGES[i - 1]!)}–${num(BAND_EDGES[i]!)}`,
    bottom: unitWord,
    label: i === 0 ? `Under ${f.distance(BAND_EDGES[0]!)}` : i === BAND_EDGES.length ? `${f.distance(BAND_EDGES[i - 1]!)} or more` : `${f.distance(BAND_EDGES[i - 1]!)} to ${f.distance(BAND_EDGES[i]!)}`,
    value: n,
  }));
  const topBand = bandRows.reduce((b, r, i) => (r.value > (bandRows[b]?.value ?? -1) ? i : b), 0);
  const bandNote = bandRows[topBand]?.value ? `Most are ${bandRows[topBand]!.label.charAt(0).toLowerCase()}${bandRows[topBand]!.label.slice(1)}.` : undefined;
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

  // Days in a row with an activity, counting back from today (or yesterday when today has none yet).
  let streak = 0;
  for (let d = daily.has(today) ? today : addDays(today, -1); daily.has(d); d = addDays(d, -1)) streak += 1;
  const topSport = shares[0];
  const topShare = topSport ? topSport.time / Math.max(1, shares.reduce((t, x) => t + x.time, 0)) : 0;
  const tint = (hex: string) => `${hex}1F`;
  const bests = [
    rec.longest ? { key: 'long', icon: 'straighten' as IconName, label: 'Longest', value: f.distance(rec.longest.distance), a: rec.longest, color: palette[0]! } : null,
    rec.fastest ? { key: 'fast', icon: 'speed' as IconName, label: 'Fastest average', value: f.speed(rec.fastest.averageSpeed), a: rec.fastest, color: palette[1]! } : null,
    rec.mostClimb ? { key: 'climb', icon: 'terrain' as IconName, label: 'Most climbing', value: f.elevation(rec.mostClimb.gain), a: rec.mostClimb, color: palette[2]! } : null,
    rec.longestTime ? { key: 'time', icon: 'timer' as IconName, label: 'Longest time moving', value: f.duration(rec.longestTime.movingTime), a: rec.longestTime, color: palette[6]! } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);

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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[st.heroIcon, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
            <Icon name={meta.icon} size={18} color={c.onPrimary} />
          </View>
          <T v="labelLg" style={{ color: c.onPrimary, flex: 1 }} numberOfLines={1}>{`${meta.label}, ${periodWords}`}</T>
        </View>
        <T v="displayLg" style={{ color: c.onPrimary }} numberOfLines={1}>
          {fmt(metric)(total)}
        </T>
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
        {trend(buckets.map((b) => pick(b, metric))) ? (
          <View onLayout={(e) => setHeroWidth(e.nativeEvent.layout.width)} style={{ marginTop: 2 }}>
            {heroWidth ? <Sparkline values={buckets.map((b) => pick(b, metric))} color={c.onPrimary} width={heroWidth} height={44} /> : null}
          </View>
        ) : null}
        <View style={[st.heroStats, { borderTopColor: 'rgba(255,255,255,0.22)' }]}>
          {[
            { label: 'Activities', value: String(now.length) },
            { label: 'Active days', value: `${activeDays} of ${nDays}` },
            { label: 'Day streak', value: String(streak) },
          ].map((x) => (
            <View key={x.label} style={{ flex: 1, gap: 2 }}>
              <T v="titleMd" style={{ color: c.onPrimary }} numberOfLines={1}>{x.value}</T>
              <T v="labelSm" style={{ color: c.onPrimary, opacity: 0.85 }} numberOfLines={1}>{x.label}</T>
            </View>
          ))}
        </View>
      </View>

      <View style={st.grid}>
        {METRICS.map((k, i) => {
          const v = sum(now, k.key);
          const kc = change(sum(before, k.key), v);
          const on = metric === k.key;
          const accent = palette[[0, 2, 6, 1][i]!]!;
          return (
            <Pressable
              key={k.key}
              onPress={() => setMetric(k.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Show ${k.label} in the charts`}
              style={[st.tile, { backgroundColor: on ? c.primaryContainer : c.surfaceContainerLowest, borderColor: on ? c.primary : c.outlineVariant }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[st.bubble, { backgroundColor: on ? 'rgba(255,255,255,0.2)' : tint(accent) }]}>
                  <Icon name={k.icon} size={16} color={on ? c.onPrimaryContainer : accent} />
                </View>
                <T v="labelMd" style={{ color: on ? c.onPrimaryContainer : c.onSurfaceVariant, flex: 1 }} numberOfLines={1}>
                  {k.label}
                </T>
                {on ? <Icon name="check-circle" size={16} color={c.onPrimaryContainer} /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <T v="headlineSm" style={{ color: on ? c.onPrimaryContainer : c.onSurface, flexShrink: 1 }} numberOfLines={1}>
                  {fmt(k.key)(v)}
                </T>
                {trend(buckets.map((b) => pick(b, k.key))) ? <Sparkline values={buckets.map((b) => pick(b, k.key))} color={on ? c.onPrimaryContainer : accent} width={52} height={22} /> : null}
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

      {now.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingRight: spacing.xs }}>
          {topSport ? (
            <Highlight icon={SPORT_INFO[topSport.sport].icon} color={sportColor(topSport.sport)} label="Top sport" value={SPORT_INFO[topSport.sport].short} note={`${Math.round(topShare * 100)}% of your time`} />
          ) : null}
          <Highlight icon="calendar-today" color={palette[1]!} label="Biggest day" value={WEEKDAYS[busiestDay]!} note={f.distance(weekdays[busiestDay] ?? 0)} />
          <Highlight icon="wb-sunny" color={palette[3]!} label="Usual time" value={PARTS_OF_DAY[busiestPart]!.split(',')[0]!} note={`${parts[busiestPart]} ${parts[busiestPart] === 1 ? 'activity' : 'activities'}`} />
          <Highlight icon="local-fire-department" color={palette[7]!} label="Day streak" value={`${streak} ${streak === 1 ? 'day' : 'days'}`} note={streak ? 'Keep it going' : 'Start one today'} />
        </ScrollView>
      ) : null}

      <Section icon="date-range" color={palette[0]!} title="This week" subtitle={`From Monday ${shortDay(week.thisWeek.start)}, against last week`} />
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: spacing.md, justifyContent: 'flex-end' }}>
          <Legend color={c.primary} label="This week" />
          <Legend color={c.outline} label="Last week" />
        </View>
        {[
          { label: 'Activities', icon: 'tag' as IconName, now: week.thisWeek.count, before: week.lastWeek.count, text: (v: number) => String(v) },
          { label: 'Active days', icon: 'event-available' as IconName, now: week.thisWeek.activeDays, before: week.lastWeek.activeDays, text: (v: number) => String(v) },
          { label: 'Distance', icon: 'straighten' as IconName, now: week.thisWeek.distance, before: week.lastWeek.distance, text: (v: number) => f.distance(v) },
          { label: 'Moving time', icon: 'schedule' as IconName, now: week.thisWeek.time, before: week.lastWeek.time, text: (v: number) => f.duration(v) },
          { label: 'Climbing', icon: 'terrain' as IconName, now: week.thisWeek.gain, before: week.lastWeek.gain, text: (v: number) => f.elevation(v) },
          { label: 'Effort points', icon: 'bolt' as IconName, now: week.thisWeek.effort, before: week.lastWeek.effort, text: (v: number) => String(Math.round(v)) },
        ].filter((row) => mode !== 'travel' || (row.label !== 'Effort points' && row.label !== 'Climbing')).map((row) => {
          const max = Math.max(row.now, row.before, 1e-9);
          return (
            <View key={row.label} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={row.icon} size={15} color={c.onSurfaceVariant} />
                <T v="bodyMd" style={{ flex: 1 }}>
                  {row.label}
                </T>
                <T v="titleMd" style={{ color: row.now > row.before ? c.primary : c.onSurface }}>
                  {row.text(row.now)}
                </T>
                <T v="bodySm" tone="muted" style={{ minWidth: 64, textAlign: 'right' }}>
                  {row.text(row.before)}
                </T>
              </View>
              <View style={[st.track, { backgroundColor: c.surfaceContainer }]}>
                <View style={[st.fill, { width: `${(row.now / max) * 100}%`, backgroundColor: c.primary }]} />
              </View>
              <View style={[st.trackThin, { backgroundColor: c.surfaceContainer }]}>
                <View style={[st.fill, { width: `${(row.before / max) * 100}%`, backgroundColor: c.outline }]} />
              </View>
            </View>
          );
        })}
        {mode === 'travel' ? null : (
        <View style={[st.note, { backgroundColor: c.surfaceContainerLow }]}>
          <Icon name="flag" size={16} color={c.primary} />
          <T v="bodySm" style={{ flex: 1 }}>
            {week.lastWeek.count === 0
              ? 'Nothing recorded last week to compare with.'
              : week.lastWeek.effort === 0
                ? 'Last week was all driving or riding a motorbike, which adds no effort points.'
                : week.thisWeek.effort >= week.lastWeek.effort
                  ? 'You have already matched last week’s effort.'
                  : `${Math.max(1, Math.round(week.lastWeek.effort - week.thisWeek.effort))} effort points to go to match last week.`}
          </T>
        </View>
        )}
      </Card>

      {mode === 'travel' || !more ? null : (
      <>
      <Section icon="monitor-heart" color={palette[2]!} title="Fitness" />
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <T v="titleMd">Fitness and fatigue</T>
            <InfoTip title="Fitness and fatigue">
              {`${FORM_LABEL[form].detail} Effort points are kilometres plus 1 for every 100 m of climbing (a quarter per kilometre on a bike). Fitness is your usual weekly effort over about 6 weeks, fatigue is roughly your effort in the last week, and form is fitness minus fatigue.${sport === 'all' ? '' : ` Only ${SPORT_INFO[sport].label.toLowerCase()} counts while that sport is chosen in Filter.`}`}
            </InfoTip>
          </View>
          <View style={[st.pill, { backgroundColor: form === 'tired' ? c.errorContainer : c.primaryContainer }]}>
            <T v="labelMd" style={{ color: form === 'tired' ? c.onErrorContainer : c.onPrimaryContainer }}>
              {FORM_LABEL[form].title}
            </T>
          </View>
        </View>
        {fitLast ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {[
              { label: 'Fitness', value: perWeek(fitLast.fitness), color: palette[0]! },
              { label: 'Fatigue', value: perWeek(fitLast.fatigue), color: palette[1]! },
              { label: 'Form', value: `${fitLast.form >= 0 ? '+' : '−'}${perWeek(Math.abs(fitLast.form))}`, color: c.onSurfaceVariant },
            ].map((x) => (
              <View key={x.label} style={[st.small, { backgroundColor: tint(x.color === c.onSurfaceVariant ? c.outline : x.color), borderColor: c.outlineVariant }]}>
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
      </Card>
      </>
      )}

      <Section icon="show-chart" color={palette[6]!} title="Trends" subtitle={`${meta.label} over ${periodWords}`} />
      <ChartCard icon={meta.icon} color={palette[0]!} title={`${meta.label} per ${UNIT_WORD[unit]}`} info="Tap a bar to see its value. The dashed line is your average.">
        <BarChart
          values={buckets.map((b) => pick(b, metric))}
          labels={buckets.map((b) => bucketLabel(b.start, unit))}
          format={fmt(metric)}
          labelEvery={Math.max(1, Math.ceil(buckets.length / 6))}
          average
        />
      </ChartCard>

      {cumNow.length > 1 ? (
        <ChartCard icon="stacked-line-chart" color={palette[2]!} title="Distance building up" subtitle="This period against the period before">
          <CompareChart
            now={cumNowShown}
            before={cumBefore}
            labels={cumNow.map((_, i) => `Day ${i + 1} of ${cumNow.length}`)}
            format={(v) => f.distance(v)}
            nowLabel="This period"
            beforeLabel="Before"
          />
        </ChartCard>
      ) : null}

      {speedTrend.length > 1 ? (
        <ChartCard icon="speed" color={palette[1]!} title="Average speed" info="Each point is one activity, up to the last 30.">
          <LineChart
            values={speedTrend.map((a) => a.averageSpeed)}
            labels={speedTrend.map((a) => `${a.name}, ${shortDay(dayKey(a.startedAt, offset))}`)}
            format={(v) => f.speed(v)}
          />
        </ChartCard>
      ) : null}

      {!more ? (
        <Button label="Show more insights" icon="insights" kind="tonal" onPress={() => (animateNext(), setMore(true))} />
      ) : (
      <>
      <Section icon="insights" color={palette[3]!} title="Your habits" />
      <View style={st.grid}>
        <Mini icon="event-available" color={palette[0]!} label="Active days" value={`${activeDays} of ${nDays}`} />
        <Mini icon="straighten" color={palette[2]!} label="Per activity" value={now.length ? f.distance(sum(now, 'distance') / now.length) : '–'} />
        <Mini icon="speed" color={palette[1]!} label="Average speed" value={distTime > 0 ? f.speed(sum(now, 'distance') / (distTime / 1000)) : '–'} />
        <Mini icon="timer" color={palette[6]!} label="Time per activity" value={now.length ? clockLabel(distTime / now.length) : '–'} />
      </View>

      {shares.length ? (
        <ChartCard icon="donut-large" color={palette[4]!} title="Time by sport">
          <Donut parts={shares.map((s) => ({ key: s.sport, label: SPORT_INFO[s.sport].label, value: s.time, color: sportColor(s.sport) }))} format={(v) => f.duration(v)} />
        </ChartCard>
      ) : null}

      {now.length ? (
        <>
          <ChartCard icon="wb-sunny" color={palette[3]!} title="When you go out" subtitle={`Mostly in the ${PARTS_OF_DAY[busiestPart]!.split(',')[0]!.toLowerCase()}.`}>
            <HBars
              rows={parts.map((n, i) => ({ key: String(i), label: PARTS_OF_DAY[i]!, value: n, text: `${n} ${n === 1 ? 'activity' : 'activities'}` }))}
            />
          </ChartCard>
          <ChartCard icon="calendar-today" color={palette[1]!} title="Distance by weekday" subtitle={`${WEEKDAYS[busiestDay]} is your biggest day.`}>
            <BarChart values={weekdays} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} format={(v) => f.distance(v)} height={110} average />
          </ChartCard>
          <ChartCard icon="straighten" color={palette[2]!} title="How far you usually go" subtitle={bandNote}>
            <Histogram color={c.tertiary} rows={bandRows} />
          </ChartCard>
        </>
      ) : (
        <Card>
          <T tone="muted">{`No activities in ${periodWords}. Try a longer period in Filter.`}</T>
        </Card>
      )}

      <ChartCard icon="grid-view" color={palette[5]!} title="Last 20 weeks" info="Each square is a day. Darker squares mean a longer distance.">
        <Heatmap
          days={heat}
          values={heat.map((d) => daily.get(d)?.distance ?? 0)}
          format={(d, v) => `${new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? f.distance(v) : 'no activity'}`}
        />
      </ChartCard>

      </>
      )}

      <Section icon="emoji-events" color={palette[3]!} title="Bests in this period" subtitle={bests.length ? 'Tap one to open the activity' : undefined} />
      {bests.length ? (
        <View style={st.grid}>
          {bests.map((b) => (
            <Pressable
              key={b.key}
              onPress={() => router.push(`/activity/${b.a.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${b.label}: ${b.value}, ${b.a.name}`}
              style={({ pressed }) => [st.tile, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, opacity: pressed ? 0.85 : 1 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[st.bubble, { backgroundColor: tint(b.color) }]}>
                  <Icon name={b.icon} size={16} color={b.color} />
                </View>
                <T v="labelMd" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
                  {b.label}
                </T>
              </View>
              <T v="headlineSm" numberOfLines={1}>{b.value}</T>
              <T v="bodySm" tone="muted" numberOfLines={1}>{b.a.name}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ListRow icon="emoji-events" title="Statistics and all-time records" subtitle="Totals for any dates you pick" onPress={() => router.push('/stats')} />
    </Screen>
  );
}

/** A section heading with a coloured icon and a short line under it. */
function Section({ icon, color, title, subtitle }: { icon: IconName; color: string; title: string; subtitle?: string }) {
  const { colors: c } = useApp();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
      <View style={[st.sectionIcon, { backgroundColor: `${color}26` }]}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="titleMd">{title}</T>
        {subtitle ? (
          <T v="bodySm" style={{ color: c.onSurfaceVariant }} numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/** A chart in a card, with a coloured icon, a title and an optional line about it. */
function ChartCard({ icon, color, title, subtitle, info, children }: { icon: IconName; color: string; title: string; subtitle?: string; info?: string; children: ReactNode }) {
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[st.bubble, { backgroundColor: `${color}1F` }]}>
          <Icon name={icon} size={16} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <T v="titleMd" style={{ flexShrink: 1 }}>
              {title}
            </T>
            {info ? <InfoTip title={title}>{info}</InfoTip> : null}
          </View>
          {subtitle ? (
            <T v="bodySm" tone="muted">
              {subtitle}
            </T>
          ) : null}
        </View>
      </View>
      {children}
    </Card>
  );
}

/** A small coloured card in the row of highlights. */
function Highlight({ icon, color, label, value, note }: { icon: IconName; color: string; label: string; value: string; note: string }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.highlight, { backgroundColor: `${color}1A`, borderColor: `${color}40` }]}>
      <View style={[st.bubble, { backgroundColor: color }]}>
        <Icon name={icon} size={16} color="#FFFFFF" />
      </View>
      <T v="labelMd" style={{ color: c.onSurfaceVariant }} numberOfLines={1}>
        {label}
      </T>
      <T v="titleMd" numberOfLines={1}>
        {value}
      </T>
      <T v="bodySm" tone="muted" numberOfLines={1}>
        {note}
      </T>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <T v="labelSm" tone="muted">
        {label}
      </T>
    </View>
  );
}

function Mini({ icon, color, label, value }: { icon: IconName; color: string; label: string; value: string }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.tile, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={[st.bubble, { backgroundColor: `${color}1F` }]}>
          <Icon name={icon} size={16} color={color} />
        </View>
        <T v="labelMd" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </T>
      </View>
      <T v="titleLg">{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { width: '48.5%', flexGrow: 1, gap: 6, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  hero: { padding: spacing.lg, gap: spacing.sm, overflow: 'hidden' },
  heroIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  heroStats: { flexDirection: 'row', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, marginTop: 2 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  small: { flex: 1, gap: 2, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.md, borderWidth: 1 },
  bubble: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  sectionIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  highlight: { width: 150, gap: 4, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  trackThin: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radii.md },
});
