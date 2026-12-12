import { isVehicle } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { Screen } from '../components/Screen';
import { Timeline } from '../components/Timeline';
import { Chip, Empty, Notice } from '../components/ui';
import { useApp } from '../state/app';

type Filter = 'all' | 'car' | 'two-wheeler' | 'outdoor';

export default function TimelineScreen() {
  const { repos, dataVersion, settings, colors: c } = useApp();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [maps, setMaps] = useState(true);

  useEffect(() => {
    repos.activities.list({ limit: 1000 }).then(setActivities);
  }, [repos, dataVersion]);

  const list = useMemo(
    () => (activities ?? []).filter((a) => filter === 'all' || (filter === 'outdoor' ? !isVehicle(a.sport) : a.sport === filter)),
    [activities, filter],
  );

  return (
    <Screen title="Timeline" subtitle="Your recorded activities, newest first">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label="Car" icon="directions-car" selected={filter === 'car'} onPress={() => setFilter('car')} />
        <Chip label="Two-wheeler" icon="two-wheeler" selected={filter === 'two-wheeler'} onPress={() => setFilter('two-wheeler')} />
        <Chip label="On foot and bike" icon="hiking" selected={filter === 'outdoor'} onPress={() => setFilter('outdoor')} />
        <Chip label={maps ? 'Hide maps' : 'Show maps'} icon="map" selected={maps} onPress={() => setMaps((m) => !m)} />
      </ScrollView>
      {!settings.allowOnlineServices ? <Notice icon="cloud-off">Place names are looked up online. Turn on online services in Settings to see them.</Notice> : null}
      {activities === null ? (
        <ActivityIndicator color={c.primary} />
      ) : list.length === 0 ? (
        <Empty icon="timeline" title="Nothing here yet" body="Activities you record show up here by day, with start and end times and places." />
      ) : (
        <Timeline key={filter} activities={list} showMaps={maps} />
      )}
    </Screen>
  );
}
