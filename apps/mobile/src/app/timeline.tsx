import { isMotorised } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Sheet, SheetRow } from '../components/Sheet';
import { Timeline } from '../components/Timeline';
import { Chip, Empty, Notice, T, ToggleRow, type IconName } from '../components/ui';
import { ModeSwitch } from '../components/ModeSwitch';
import { inMode } from '../lib/sports';
import { useApp } from '../state/app';

type Filter = 'all' | 'car' | 'two-wheeler' | 'outdoor';
type Period = 'all' | 'week' | 'month' | 'year';

const PERIOD_DAYS: Record<Exclude<Period, 'all'>, number> = { week: 7, month: 30, year: 365 };
const PERIOD_LABEL: Record<Exclude<Period, 'all'>, string> = { week: 'Last 7 days', month: 'Last 30 days', year: 'Last year' };
const FILTERS: Array<{ key: Filter; label: string; icon?: IconName }> = [
  { key: 'all', label: 'All' },
  { key: 'car', label: 'Car', icon: 'directions-car' },
  { key: 'two-wheeler', label: 'Two-wheeler', icon: 'two-wheeler' },
  { key: 'outdoor', label: 'On foot and bike', icon: 'hiking' },
];

export default function TimelineScreen() {
  const { repos, dataVersion, settings, colors: c } = useApp();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [maps, setMaps] = useState(true);
  const [period, setPeriod] = useState<Period>('all');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // A filter from the other side of the Fitness or Travel switch would hide everything.
    if (filter !== 'all' && settings.trackMode !== 'all' && (settings.trackMode === 'fitness') !== (filter === 'outdoor')) setFilter('all');
  }, [settings.trackMode, filter]);
  const changed = (filter === 'all' ? 0 : 1) + (period === 'all' ? 0 : 1);

  useEffect(() => {
    repos.activities.list({ limit: 1000 }).then((list) => setActivities(list.filter((a) => inMode(a.sport, settings.trackMode))));
  }, [repos, dataVersion, settings.trackMode]);

  const list = useMemo(
    () => {
      const since = period === 'all' ? 0 : Date.now() - PERIOD_DAYS[period] * 86_400_000;
      return (activities ?? []).filter((a) => a.startedAt >= since && (filter === 'all' || (filter === 'outdoor' ? !isMotorised(a.sport) : a.sport === filter)));
    },
    [activities, filter, period],
  );

  return (
    <Screen title="Timeline" subtitle="Your recorded activities, newest first">
      <ModeSwitch />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Chip label={changed ? `Filter (${changed})` : 'Filter'} icon="tune" selected={changed > 0} onPress={() => setOpen(true)} />
        <T v="bodySm" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {activities === null ? '' : `${list.length} ${list.length === 1 ? 'activity' : 'activities'}${period === 'all' ? '' : ` • ${PERIOD_LABEL[period]}`}`}
        </T>
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title="Filter the timeline">
        <SheetRow title="Type">
          {FILTERS.filter((x) => x.key === 'all' || settings.trackMode === 'all' || (settings.trackMode === 'fitness') === (x.key === 'outdoor')).map((x) => (
            <Chip key={x.key} label={x.label} {...(x.icon ? { icon: x.icon } : {})} selected={filter === x.key} onPress={() => setFilter(x.key)} />
          ))}
        </SheetRow>
        <SheetRow title="Time">
          {(['all', 'week', 'month', 'year'] as const).map((k) => (
            <Chip key={k} label={k === 'all' ? 'Any time' : PERIOD_LABEL[k]} selected={period === k} onPress={() => setPeriod(k)} />
          ))}
        </SheetRow>
        <ToggleRow icon="map" title="Small maps" subtitle="A map of each activity in the list" value={maps} onChange={setMaps} />
      </Sheet>
      {!settings.allowOnlineServices ? <Notice icon="cloud-off">Place names are looked up online. Turn on online services in Settings to see them.</Notice> : null}
      {activities === null ? (
        <ActivityIndicator color={c.primary} />
      ) : list.length === 0 ? (
        <Empty
          icon="timeline"
          title={activities.length ? 'Nothing matches' : 'Nothing here yet'}
          body={activities.length ? 'Try another filter.' : 'Activities you record show up here by day, with start and end times and places.'}
        />
      ) : (
        <Timeline key={`${filter}-${period}`} activities={list} showMaps={maps} />
      )}
    </Screen>
  );
}
