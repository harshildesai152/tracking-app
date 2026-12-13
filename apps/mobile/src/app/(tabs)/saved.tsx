import { applyFilter, DEFAULT_FILTER, isVehicle, type ListFilter } from '@tracking/core';
import type { Activity, Collection, RouteSummary, SavedPlace } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { FilterBar } from '../../components/FilterBar';
import { ActivityRow, RouteRow } from '../../components/RouteRow';
import { Screen } from '../../components/Screen';
import { Button, Card, Chip, Empty, Field, ListRow, Segmented } from '../../components/ui';
import { useApp } from '../../state/app';

type Tab = 'planned' | 'done' | 'collections' | 'places';

export default function SavedScreen() {
  const { repos, dataVersion, dataChanged } = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>('planned');
  useEffect(() => {
    if (params.tab === 'planned' || params.tab === 'done' || params.tab === 'collections' || params.tab === 'places') setTab(params.tab);
  }, [params.tab]);
  const [search, setSearch] = useState('');
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [newName, setNewName] = useState('');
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
  const doneSearched = q ? activities.filter((a) => a.name.toLowerCase().includes(q)) : activities;
  const doneShown = useMemo(
    () => applyFilter(doneSearched, doneFilter, (a) => ({ name: a.name, sport: a.sport, distance: a.distance, gain: a.gain, at: a.startedAt }), (a) => (isVehicle(a.sport) ? a.sport : 'outdoor')),
    [doneSearched, doneFilter],
  );
  const routesShown = useMemo(
    () =>
      applyFilter(
        routes,
        routeFilter,
        (r) => ({ name: r.name, sport: r.sport, distance: r.distance, gain: r.gain, at: r.createdAt }),
        (r) => (r.routingOptions && Array.isArray(r.routingOptions.joinedParts) ? 'joined' : r.source),
      ),
    [routes, routeFilter],
  );
  const named = (name: string) => !q || name.toLowerCase().includes(q);
  const collectionsShown = collections.filter((col) => named(col.name));
  const placesShown = places.filter((p) => named(p.name) || named(p.notes ?? ''));

  return (
    <Screen back={false} title="Saved" right={<Chip label="GPX" icon="file-upload" onPress={() => router.push('/gpx')} />}>
      <Segmented<Tab>
        options={[
          { key: 'planned', label: 'Planned' },
          { key: 'done', label: 'Completed' },
          { key: 'collections', label: 'Collections' },
          { key: 'places', label: 'Places' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'done' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Route history" icon="layers" kind="tonal" style={{ flex: 1 }} onPress={() => router.push('/history')} />
          <Button label="Timeline" icon="timeline" kind="tonal" style={{ flex: 1 }} onPress={() => router.push('/timeline')} />
        </View>
      ) : null}
      <Field label="Search" value={search} onChangeText={setSearch} placeholder={tab === 'places' ? 'Name or note' : 'Name'} />

      {tab === 'planned' && routes.length ? (
        <FilterBar
          value={routeFilter}
          onChange={setRouteFilter}
          shown={routesShown.length}
          total={routes.length}
          kindTitle="Made by"
          kinds={[
            { key: 'planned', label: 'Planned' },
            { key: 'recorded', label: 'From a recording' },
            { key: 'joined', label: 'Joined' },
            { key: 'imported', label: 'Imported' },
          ]}
        />
      ) : null}
      {tab === 'done' && activities.length ? <FilterBar
          value={doneFilter}
          onChange={setDoneFilter}
          shown={doneShown.length}
          total={doneSearched.length}
          kinds={[
            { key: 'car', label: 'Car' },
            { key: 'two-wheeler', label: 'Two-wheeler' },
            { key: 'outdoor', label: 'On foot and bike' },
          ]}
        /> : null}

      {tab === 'planned' &&
        (routesShown.length ? (
          routesShown.map((r) => <RouteRow key={r.id} r={r} />)
        ) : routes.length ? (
          <Empty icon="filter-list" title="Nothing matches" body="Change or clear the filters to see more." action={<Button label="Clear filters" compact onPress={() => setRouteFilter(DEFAULT_FILTER)} />} />
        ) : (
          <Empty icon="route" title="No saved routes" body="Plan a route, open a trail from Discover, or import a GPX file." action={<Button label="Plan a route" compact onPress={() => router.push('/plan')} />} />
        ))}

      {tab === 'done' && (doneShown.length ? doneShown.map((a) => <ActivityRow key={a.id} a={a} />) : doneSearched.length ? <Empty icon="filter-list" title="Nothing matches" body="Change or clear the filters to see more." action={<Button label="Clear filters" compact onPress={() => setDoneFilter(DEFAULT_FILTER)} />} /> : <Empty icon="hiking" title="No completed activities" body="Recorded and imported activities show here." />)}

      {tab === 'collections' && (
        <>
          <Card style={{ gap: spacing.sm }}>
            <Field label="New collection" value={newName} onChangeText={setNewName} placeholder="For example: Summer in the Alps" />
            <Button
              label="Create collection"
              kind="tonal"
              disabled={!newName.trim()}
              onPress={async () => {
                const id = await repos.collections.create(newName.trim());
                setNewName('');
                dataChanged();
                router.push(`/collection/${id}`);
              }}
            />
          </Card>
          {collectionsShown.map((col) => (
            <ListRow key={col.id} icon="folder-open" title={col.name} subtitle={`${col.itemCount} item${col.itemCount === 1 ? '' : 's'}`} onPress={() => router.push(`/collection/${col.id}`)} />
          ))}
        </>
      )}

      {tab === 'places' && (
        <>
          <Button label="Save a place" icon="add-location-alt" kind="tonal" onPress={() => router.push('/place/new')} />
          {placesShown.length ? (
            placesShown.map((p) => (
              <ListRow key={p.id} icon="place" title={p.name} subtitle={p.notes || `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`} onPress={() => router.push(`/place/new?id=${p.id}`)} />
            ))
          ) : (
            <View>
              <Empty icon="place" title="No saved places" body="Save viewpoints, parking spots or huts with a photo and a note." />
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
