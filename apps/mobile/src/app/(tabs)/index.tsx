import type { LatLng } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { OSM_ATTRIBUTION, trailGeometry, trailsNear, type TrailSummary } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityRow } from '../../components/RouteRow';
import { Screen } from '../../components/Screen';
import { MenuSheet } from '../../components/ActionMenu';
import { InfoTip } from '../../components/InfoTip';
import { Button, Card, Chip, Empty, Icon, IconButton, type IconName, ListRow, Notice, SectionTitle, Skeleton, T } from '../../components/ui';
import { WeatherCard } from '../../components/WeatherCard';
import { useFormat } from '../../lib/format';
import { routeFromLine } from '../../lib/importLine';
import { currentPosition } from '../../lib/location';
import { providerContext } from '../../lib/providers';
import { inMode } from '../../lib/sports';
import { useApp } from '../../state/app';
import { FITNESS_SPEED_FACTOR } from '@tracking/db';
import { animateNext } from '../../components/motion';

type Filter = 'all' | TrailSummary['sport'];
const TRAIL_FILTERS: ReadonlyArray<readonly [Filter, string, IconName]> = [
  ['all', 'All trails', 'layers'],
  ['hiking', 'Hiking', 'hiking'],
  ['cycling', 'Cycling', 'directions-bike'],
  ['mountain-biking', 'Mountain biking', 'terrain'],
];

export default function DiscoverScreen() {
  const { repos, settings, dataVersion, dataChanged, colors: c } = useApp();
  const f = useFormat();
  const [here, setHere] = useState<LatLng | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [trails, setTrails] = useState<TrailSummary[] | null>(null);
  const [trailError, setTrailError] = useState<string | null>(null);
  const [loadingTrails, setLoadingTrails] = useState(false);
  const [opening, setOpening] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [recent, setRecent] = useState<Activity[]>([]);

  useEffect(() => {
    // Follows the Fitness or Travel switch; Both shows the last three as before.
    const mode = settings.trackMode;
    repos.activities
      .list({ limit: mode === 'all' ? 3 : 60 })
      .then((a) => setRecent(a.filter((x) => x.status === 'finished' && inMode(x.sport, mode)).slice(0, 3)));
  }, [repos, dataVersion, settings.trackMode]);

  const locate = useCallback(async () => {
    setLocError(null);
    try {
      const p = await currentPosition();
      if (p) setHere({ lat: p.lat, lon: p.lon });
      else setLocError('Your position is not available yet. Try again outdoors.');
    } catch (e) {
      setLocError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const findTrails = useCallback(async () => {
    if (!here) return;
    setLoadingTrails(true);
    setTrailError(null);
    try {
      setTrails(await trailsNear(providerContext(), here));
    } catch (e) {
      setTrailError((e as Error).message);
    } finally {
      setLoadingTrails(false);
    }
  }, [here]);

  useEffect(() => {
    if (here && settings.allowOnlineServices && trails === null) findTrails();
  }, [here, settings.allowOnlineServices, trails, findTrails]);

  const open = async (t: TrailSummary) => {
    setOpening(t.id);
    try {
      const line = await trailGeometry(providerContext(), t.id);
      if (line.length < 2) throw new Error('This trail has no usable geometry in OpenStreetMap.');
      const sport = t.sport === 'hiking' ? 'hiking' : t.sport === 'mountain-biking' ? 'mountain-biking' : 'gravel-cycling';
      const route = await routeFromLine(line, {
        name: t.name,
        sport,
        source: 'imported',
        description: [t.network ? `Network: ${t.network}` : '', t.from && t.to ? `${t.from} to ${t.to}` : '', OSM_ATTRIBUTION].filter(Boolean).join('\n'),
        lookUpElevation: settings.allowOnlineServices,
        speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel],
      });
      const id = await repos.routes.create(route);
      dataChanged();
      router.push(`/route/${id}`);
    } catch (e) {
      Alert.alert('Trail could not open', (e as Error).message);
    } finally {
      setOpening(null);
    }
  };

  const [allTrails, setAllTrails] = useState(false);
  const shown = (trails ?? []).filter((t) => filter === 'all' || t.sport === filter);

  return (
    <Screen
      back={false}
      title="Discover"
      subtitle={settings.profileName ? `Hi ${settings.profileName}` : 'Trails and weather near you'}
    >
      {locError ? <Notice tone="warning">{locError}</Notice> : null}
      <WeatherCard at={here} hero title="Weather now" />

      <SectionTitle
        right={
          settings.allowOnlineServices ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <InfoTip title="Marked trails nearby">Named hiking and cycling trails within 15 km of you, from OpenStreetMap. Tap one to see it on the map and follow it.</InfoTip>
              <IconButton icon="filter-list" label="Filter trails" size={36} onPress={() => setFilterOpen(true)} />
              {here ? <IconButton icon="refresh" label="Refresh trails" size={36} onPress={findTrails} /> : null}
            </View>
          ) : undefined
        }
      >
        Marked trails nearby
      </SectionTitle>
      {!settings.allowOnlineServices ? (
        <Notice>Turn on online services in Settings to see trails near you.</Notice>
      ) : (
        <>
          {filter !== 'all' ? (
            <View style={{ flexDirection: 'row' }}>
              <Chip label={TRAIL_FILTERS.find(([k]) => k === filter)![1]} icon="close" selected onPress={() => setFilter('all')} />
            </View>
          ) : null}
          <MenuSheet
            open={filterOpen}
            onClose={() => setFilterOpen(false)}
            title="Show trails for"
            actions={TRAIL_FILTERS.map(([k, l, icon]) => ({ key: k, label: l, icon: filter === k ? 'check-circle' : icon, onPress: () => setFilter(k) }))}
          />
          {trailError ? (
            <>
              <Notice tone="warning">{trails?.length ? `${trailError} Showing the trails found earlier.` : trailError}</Notice>
              <Button label="Try again" icon="refresh" kind="tonal" onPress={findTrails} loading={loadingTrails} />
            </>
          ) : null}
          {loadingTrails ? (
            <Card style={{ gap: spacing.md }}>
              <Skeleton height={18} width="70%" />
              <Skeleton height={18} width="55%" />
              <Skeleton height={18} width="62%" />
            </Card>
          ) : null}
          {trails && !loadingTrails && shown.length === 0 ? <T tone="muted">No named trails of this kind within 15 km in OpenStreetMap.</T> : null}
          {/* Build 104: trails sit together in one card, five at first. */}
          {shown.length && !loadingTrails ? (
          <Card style={{ gap: 0, paddingVertical: spacing.xs }}>
          {shown.slice(0, allTrails ? 20 : 5).map((t) => (
            <ListRow
              key={t.id}
              icon={t.sport === 'hiking' ? 'hiking' : 'directions-bike'}
              title={t.name}
              subtitle={[t.distanceKm ? `${f.distance(t.distanceKm * 1000)} long` : null, `${f.distance(t.distanceFromYou)} away`, t.network].filter(Boolean).join(' • ')}
              onPress={() => open(t)}
              right={opening === t.id ? <T tone="muted">Opening…</T> : <Icon name="chevron-right" color={c.onSurfaceVariant} />}
            />
          ))}
          {shown.length > 5 && !allTrails ? <Button label={`Show all ${Math.min(shown.length, 20)}`} kind="ghost" compact onPress={() => (animateNext(), setAllTrails(true))} /> : null}
          </Card>
          ) : null}
          {trails?.length ? (
            <T v="labelSm" tone="muted">
              {OSM_ATTRIBUTION}
            </T>
          ) : null}
        </>
      )}

      <SectionTitle right={<IconButton icon="bar-chart" label="Statistics" size={36} onPress={() => router.push('/stats')} />}>Your recent activities</SectionTitle>
      {recent.length ? (
        recent.map((a) => <ActivityRow key={a.id} a={a} />)
      ) : (
        <Card>
          <Empty icon="hiking" title="No activities yet" body="Tap Record below to track your first outing." action={<Button label="Start recording" compact onPress={() => router.push('/navigate')} />} />
        </Card>
      )}
    </Screen>
  );
}
