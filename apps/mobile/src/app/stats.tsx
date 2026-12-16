import { daysBetween, dayKey, inRange, rangeBuckets, recordsOf, unitFor, type PeriodBucket, type Sport } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { BarChart } from '../components/Charts';
import { RangeFilter } from '../components/RangeFilter';
import { Screen } from '../components/Screen';
import { Button, Card, Chip, Empty, ListRow, Segmented, StatRow, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { bucketLabel, choiceLabel, resolveRange, shortDay, UNIT_WORD, type RangeChoice } from '../lib/ranges';
import { inMode, RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';

type Metric = 'distance' | 'gain' | 'time';
const LIST_STEP = 20;

export default function StatsScreen() {
  const { repos, dataVersion, settings } = useApp();
  const mode = settings.trackMode;
  const f = useFormat();
  const [all, setAll] = useState<Activity[]>([]);
  const [choice, setChoice] = useState<RangeChoice>({ preset: 'all' });
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [metric, setMetric] = useState<Metric>('distance');
  const [filterOpen, setFilterOpen] = useState(false);
  const [shown, setShown] = useState(LIST_STEP);
  const [listTab, setListTab] = useState<'records' | 'activities'>('records');
  const offset = -new Date().getTimezoneOffset();
  const today = dayKey(Date.now(), offset);

  useEffect(() => {
    repos.activities.list({ limit: 10_000 }).then((list) => setAll(list.filter((a) => a.status === 'finished' && inMode(a.sport, mode))));
  }, [repos, dataVersion, mode]);
  useEffect(() => {
    if (sport !== 'all' && !inMode(sport, mode)) setSport('all');
  }, [mode, sport]);
  useEffect(() => setShown(LIST_STEP), [choice, sport]);

  const first = useMemo(
    () => all.reduce<string | undefined>((m, a) => {
      const k = dayKey(a.startedAt, offset);
      return !m || k < m ? k : m;
    }, undefined),
    [all, offset],
  );
  const range = resolveRange(choice, today, first);
  const unit = unitFor(range);
  const acts = useMemo(() => (sport === 'all' ? all : all.filter((a) => a.sport === sport)), [all, sport]);
  const list = useMemo(() => inRange(acts, range, offset).sort((a, b) => b.startedAt - a.startedAt), [acts, range.from, range.to, offset]);
  const buckets = useMemo(() => rangeBuckets(acts, range, offset, unit), [acts, range.from, range.to, offset, unit]);
  const rec = recordsOf(list);
  const tot = list.reduce((s, a) => ({ distance: s.distance + a.distance, gain: s.gain + a.gain, time: s.time + a.movingTime }), { distance: 0, gain: 0, time: 0 });
  const filtered = !('preset' in choice) || choice.preset !== 'all' || sport !== 'all';
  const fmt = (v: number) => (metric === 'distance' ? f.distance(v) : metric === 'gain' ? f.elevation(v) : f.duration(v));
  const pick = (b: PeriodBucket) => (metric === 'distance' ? b.distance : metric === 'gain' ? b.gain : b.time);
  const nDays = daysBetween(range.from, range.to) + 1;
  const busiest = buckets.reduce<PeriodBucket | null>((m, b) => (!m || pick(b) > pick(m) ? b : m), null);

  return (
    <Screen title="Statistics" subtitle="From activities saved on this phone">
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
      <T v="bodySm" tone="muted">{`${shortDay(range.from)} to ${shortDay(range.to)}, ${nDays} ${nDays === 1 ? 'day' : 'days'}`}</T>

      <Card style={{ gap: spacing.md }}>
        <StatRow
          items={[
            { label: 'Activities', value: String(list.length) },
            { label: 'Distance', value: f.distance(tot.distance) },
            { label: 'Climb', value: f.elevation(tot.gain) },
            { label: 'Time', value: f.duration(tot.time) },
          ]}
        />
      </Card>

      {!all.length ? (
        <Empty icon="bar-chart" title="Nothing to show yet" body="Finish an activity to see your totals here." />
      ) : !list.length ? (
        <Card style={{ gap: spacing.sm }}>
          <T tone="muted">No activities match this filter.</T>
          <Button label="Show all time, all sports" kind="tonal" onPress={() => { setChoice({ preset: 'all' }); setSport('all'); }} />
        </Card>
      ) : (
        <>
          <Segmented options={[{ key: 'distance', label: 'Distance' }, { key: 'gain', label: 'Climb' }, { key: 'time', label: 'Time' }]} value={metric} onChange={setMetric} />
          <Card style={{ gap: spacing.sm }}>
            <T v="titleMd">{`Per ${UNIT_WORD[unit]}`}</T>
            <BarChart
              values={buckets.map(pick)}
              labels={buckets.map((b) => bucketLabel(b.start, unit))}
              format={fmt}
              labelEvery={Math.max(1, Math.ceil(buckets.length / 6))}
              average
            />
            {busiest && pick(busiest) > 0 ? (
              <T v="bodySm" tone="muted">{`Biggest ${UNIT_WORD[unit]}: ${bucketLabel(busiest.start, unit)}, ${fmt(pick(busiest))}.`}</T>
            ) : null}
          </Card>

          <Segmented
            options={[
              { key: 'records', label: 'Records', icon: 'emoji-events' },
              { key: 'activities', label: `Activities (${list.length})`, icon: 'list' },
            ]}
            value={listTab}
            onChange={setListTab}
          />
          {listTab === 'records' ? (
            <>
          <T v="bodySm" tone="muted">Your best in this period. Tap one to open it.</T>
          {rec.longest ? <ListRow icon="straighten" title="Longest distance" subtitle={`${f.distance(rec.longest.distance)} • ${rec.longest.name}`} onPress={() => router.push(`/activity/${rec.longest!.id}`)} /> : null}
          {rec.mostClimb ? <ListRow icon="trending-up" title="Most climbing" subtitle={`${f.elevation(rec.mostClimb.gain)} • ${rec.mostClimb.name}`} onPress={() => router.push(`/activity/${rec.mostClimb!.id}`)} /> : null}
          {rec.longestTime ? <ListRow icon="timer" title="Longest time moving" subtitle={`${f.duration(rec.longestTime.movingTime)} • ${rec.longestTime.name}`} onPress={() => router.push(`/activity/${rec.longestTime!.id}`)} /> : null}
          {rec.fastest ? <ListRow icon="speed" title="Fastest average" subtitle={`${f.speed(rec.fastest.averageSpeed)} • ${rec.fastest.name}`} onPress={() => router.push(`/activity/${rec.fastest!.id}`)} /> : null}
            </>
          ) : (
            <>
          {list.slice(0, shown).map((a) => (
            <ListRow
              key={a.id}
              icon={SPORT_INFO[a.sport].icon}
              title={a.name}
              subtitle={`${shortDay(dayKey(a.startedAt, offset))} • ${f.distance(a.distance)} • ${f.duration(a.movingTime)}`}
              onPress={() => router.push(`/activity/${a.id}`)}
            />
          ))}
          {list.length > shown ? <Button label={`Show ${Math.min(LIST_STEP, list.length - shown)} more`} kind="outline" onPress={() => setShown((n) => n + LIST_STEP)} /> : null}
            </>
          )}
        </>
      )}
    </Screen>
  );
}
