import { applyFilter, DEFAULT_FILTER, isVehicle, type ListFilter } from '@tracking/core';
import type { Activity, Collection, RouteSummary, SavedPlace } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { FilterBar } from '../../components/FilterBar';
import { ActivityRow, RouteRow } from '../../components/RouteRow';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { Button, Empty, Field, IconButton, ListRow, Segmented } from '../../components/ui';
import { inMode, MODE_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';

type Tab = 'planned' | 'done' | 'collections' | 'places';

export default function SavedScreen() {
  const { repos, dataVersion, dataChanged, settings } = useApp();
  const mode = settings.trackMode;
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>('planned');
  useEffect(() => {
    // Build 103: no Completed tab here any more; Timeline shows finished activities.
    if (params.tab === 'planned' || params.tab === 'collections' || params.tab === 'places') setTab(params.tab);
  }, [params.tab]);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [routeFilter, setRouteFilter] = useState<ListFilter>(DEFAULT_FILTER);
  const [doneFilter, setDoneFilter] = useState<ListFilter>(DEFAULT_FILTER);

  useEffect(() => {
    repos.routes.list({ search: search.trim() || undefined, limit: 200 }).then(setRoutes);
  }, [repos, dataVersion, search]);
  useEffect(() => {
    repos.activities.list({ limit: 200 }).then((a) => setActivities(a.filter((x) => x.status === 'finished')));
    repos.collections.list().then(setCollections);
    repos.places.list().then(setPlaces);
  }, [repos, dataVersion]);

  const q = search.trim().toLowerCase();
  // The Fitness or Travel switch decides which completed activities and saved routes show.
  const doneInMode = useMemo(() => activities.filter((a) => inMode(a.sport, mode)), [activities, mode]);
  const routesInMode = useMemo(() => routes.filter((r) => inMode(r.sport, mode)), [routes, mode]);
  const doneSearched = q ? doneInMode.filter((a) => a.name.toLowerCase().includes(q)) : doneInMode;
  const doneShown = useMemo(
    () => applyFilter(doneSearched, doneFilter, (a) => ({ name: a.name, sport: a.sport, distance: a.distance, gain: a.gain, at: a.startedAt }), (a) => (isVehicle(a.sport) || a.sport === 'transit' ? a.sport : 'outdoor')),
    [doneSearched, doneFilter],
  );
  const routesShown = useMemo(
    () =>
      applyFilter(
        routesInMode,
        routeFilter,
        (r) => ({ name: r.name, sport: r.sport, distance: r.distance, gain: r.gain, at: r.createdAt }),
        (r) => (r.routingOptions && Array.isArray(r.routingOptions.joinedParts) ? 'joined' : r.source),
      ),
    [routesInMode, routeFilter],
  );
  const named = (name: string) => !q || name.toLowerCase().includes(q);
  const collectionsShown = collections.filter((col) => named(col.name));
  const placesShown = places.filter((p) => named(p.name) || named(p.notes ?? ''));

  return (
    <Screen
      back={false}
      title="Saved"
      right={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <IconButton
          icon={searchOpen ? 'search-off' : 'search'}
          label={searchOpen ? 'Close search' : 'Search saved items'}
          size={40}
          onPress={() => {
            if (searchOpen) setSearch('');
            setSearchOpen(!searchOpen);
          }}
        />
        <ActionMenu
          title="Saved"
          label="More for saved items"
          actions={[
            // Build 103: a plan starts from here too; a place can carry a note.
            { key: 'plan', label: 'Plan a new route', icon: 'add-road', hint: 'It saves here under Planned', onPress: () => router.push('/(tabs)/plan') },
            { key: 'note', label: 'Save a place with a note', icon: 'edit-note', onPress: () => router.push('/place/new') },
            { key: 'collection', label: 'New collection', icon: 'create-new-folder', onPress: () => (setTab('collections'), setCreating(true)) },
            { key: 'gpx', label: 'Import or export GPX', icon: 'file-upload', onPress: () => router.push('/gpx') },
            { key: 'history', label: 'Route history', icon: 'layers', hint: 'All recorded routes on one map', onPress: () => router.push('/history') },
            { key: 'timeline', label: 'Timeline', icon: 'timeline', hint: 'Your activities by day', onPress: () => router.push('/timeline') },
          ]}
        />
        </View>
      }
    >
      <Segmented<Tab>
        options={[
          { key: 'planned', label: 'Planned' },
          { key: 'collections', label: 'Collections' },
          { key: 'places', label: 'Places' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'done' && mode === 'travel' ? (
        <ListRow icon="layers" title="Route history" subtitle="All your trips on one map, ready to navigate again" onPress={() => router.push('/history')} />
      ) : null}
      {searchOpen ? <Field label="Search" value={search} onChangeText={setSearch} placeholder={tab === 'places' ? 'Name or note' : 'Name'} autoFocus /> : null}

      {tab === 'planned' && routesInMode.length ? (
        <FilterBar
          value={routeFilter}
          onChange={setRouteFilter}
          shown={routesShown.length}
          total={routesInMode.length}
          kindTitle="Made by"
          kinds={[
            { key: 'planned', label: 'Planned' },
            { key: 'recorded', label: 'From a recording' },
            { key: 'joined', label: 'Joined' },
            { key: 'imported', label: 'Imported' },
          ]}
        />
      ) : null}
      {tab === 'done' && doneInMode.length ? <FilterBar
          value={doneFilter}
          onChange={setDoneFilter}
          shown={doneShown.length}
          total={doneSearched.length}
          kinds={[
            { key: 'car', label: 'Car' },
            { key: 'two-wheeler', label: 'Two-wheeler' },
            { key: 'transit', label: 'Train or bus' },
            { key: 'outdoor', label: 'On foot and bike' },
          ].filter((k) => mode === 'all' || (mode === 'travel') === (k.key !== 'outdoor'))}
        /> : null}

      {tab === 'planned' &&
        (routesShown.length ? (
          routesShown.map((r) => <RouteRow key={r.id} r={r} />)
        ) : routesInMode.length ? (
          <Empty icon="filter-list" title="Nothing matches" body="Change or clear the filters to see more." action={<Button label="Clear filters" compact onPress={() => setRouteFilter(DEFAULT_FILTER)} />} />
        ) : routes.length && mode !== 'all' ? (
          <Empty icon={MODE_INFO[mode].icon} title={`No ${MODE_INFO[mode].label.toLowerCase()} routes`} body={`Saved routes for ${MODE_INFO[mode].empty} show here.`} action={<Button label="Change app mode" compact onPress={() => router.push('/settings')} />} />
        ) : (
          <Empty icon="route" title="No saved routes" body="Plan one, or open a trail from Discover." action={<Button label="Plan a route" compact onPress={() => router.push('/plan')} />} />
        ))}

      {tab === 'done' && (doneShown.length ? doneShown.map((a) => <ActivityRow key={a.id} a={a} />) : doneSearched.length ? <Empty icon="filter-list" title="Nothing matches" body="Change or clear the filters to see more." action={<Button label="Clear filters" compact onPress={() => setDoneFilter(DEFAULT_FILTER)} />} /> : activities.length && mode !== 'all' ? <Empty icon={MODE_INFO[mode].icon} title={`No ${MODE_INFO[mode].label.toLowerCase()} activities yet`} body={`Your recorded ${MODE_INFO[mode].empty} show here.`} action={<Button label="Change app mode" compact onPress={() => router.push('/settings')} />} /> : <Empty icon="hiking" title="No activities yet" body="Your recordings show here." />)}

      {tab === 'collections' && (
        <>
          <ListRow icon="create-new-folder" title="New collection" subtitle="Group routes, like a trip" onPress={() => setCreating(true)} />
          {collectionsShown.map((col) => (
            <ListRow key={col.id} icon="folder-open" title={col.name} subtitle={`${col.itemCount} item${col.itemCount === 1 ? '' : 's'}`} onPress={() => router.push(`/collection/${col.id}`)} />
          ))}
        </>
      )}

      {tab === 'places' && (
        <>
          <ListRow icon="add-location-alt" title="Save a place" subtitle="A viewpoint or parking spot" onPress={() => router.push('/place/new')} />
          {placesShown.length ? (
            placesShown.map((p) => (
              <ListRow key={p.id} icon="place" title={p.name} subtitle={p.notes || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`} onPress={() => router.push(`/place/new?id=${p.id}`)} />
            ))
          ) : (
            <View>
              <Empty icon="place" title="No saved places" body="Places you save show here." />
            </View>
          )}
        </>
      )}
      <Sheet open={creating} onClose={() => setCreating(false)} title="New collection" doneLabel="Cancel">
        <View style={{ gap: spacing.sm }}>
          <Field label="Name" value={newName} onChangeText={setNewName} placeholder="For example: Summer in the Alps" autoFocus />
          <Button
            label="Create collection"
            disabled={!newName.trim()}
            onPress={async () => {
              const id = await repos.collections.create(newName.trim());
              setNewName('');
              setCreating(false);
              dataChanged();
              router.push(`/collection/${id}`);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}
