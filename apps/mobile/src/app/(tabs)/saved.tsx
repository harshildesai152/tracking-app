import { isVehicle, type Sport } from '@tracking/core';
import type { Activity, Collection, RouteSummary, SavedPlace } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ActivityRow, RouteRow } from '../../components/RouteRow';
import { Screen } from '../../components/Screen';
import { Button, Card, Chip, Empty, Field, ListRow, Segmented } from '../../components/ui';
import { useApp } from '../../state/app';

type Tab = 'planned' | 'done' | 'collections' | 'places';
type Kind = 'all' | 'car' | 'two-wheeler' | 'outdoor';
type Sort = 'new' | 'old' | 'long' | 'short';

const SORTS: Array<{ key: Sort; label: string }> = [
  { key: 'new', label: 'Newest' },
  { key: 'old', label: 'Oldest' },
  { key: 'long', label: 'Longest' },
  { key: 'short', label: 'Shortest' },
];

const kindMatches = (kind: Kind, sport: Sport) => kind === 'all' || (kind === 'outdoor' ? !isVehicle(sport) : sport === kind);

function sorted<T extends { distance: number }>(list: readonly T[], sort: Sort, time: (x: T) => number): T[] {
  const out = [...list];
  if (sort === 'new') out.sort((a, b) => time(b) - time(a));
  else if (sort === 'old') out.sort((a, b) => time(a) - time(b));
  else if (sort === 'long') out.sort((a, b) => b.distance - a.distance);
  else out.sort((a, b) => a.distance - b.distance);
  return out;
}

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
  const [kind, setKind] = useState<Kind>('all');
  const [sort, setSort] = useState<Sort>('new');

  useEffect(() => {
    repos.routes.list({ search: search.trim() || undefined, limit: 200 }).then(setRoutes);
  }, [repos, dataVersion, search]);
  useEffect(() => {
    repos.activities.list({ limit: 200 }).then((a) => setActivities(a.filter((x) => x.status === 'finished')));
    repos.collections.list().then(setCollections);
    repos.places.list().then(setPlaces);
  }, [repos, dataVersion]);

  const q = search.trim().toLowerCase();
  const named = (name: string) => !q || name.toLowerCase().includes(q);
  const doneShown = sorted(
    activities.filter((a) => named(a.name) && kindMatches(kind, a.sport)),
    sort,
    (a) => a.startedAt,
  );
  const routesShown = sorted(
    routes.filter((r) => kindMatches(kind, r.sport)),
    sort,
    (r) => r.createdAt,
  );
  const collectionsShown = collections.filter((col) => named(col.name));
  const placesShown = places.filter((p) => named(p.name) || named(p.notes ?? ''));
  const filtered = kind !== 'all' || q !== '';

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
      {tab === 'planned' || tab === 'done' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            <Chip label="All" selected={kind === 'all'} onPress={() => setKind('all')} />
            <Chip label="Car" icon="directions-car" selected={kind === 'car'} onPress={() => setKind('car')} />
            <Chip label="Two-wheeler" icon="two-wheeler" selected={kind === 'two-wheeler'} onPress={() => setKind('two-wheeler')} />
            <Chip label="On foot and bike" icon="hiking" selected={kind === 'outdoor'} onPress={() => setKind('outdoor')} />
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {SORTS.map((x) => (
              <Chip key={x.key} label={x.label} icon={x.key === sort ? 'sort' : undefined} selected={x.key === sort} onPress={() => setSort(x.key)} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {tab === 'planned' &&
        (routesShown.length ? (
          routesShown.map((r) => <RouteRow key={r.id} r={r} />)
        ) : filtered ? (
          <Empty icon="filter-list" title="No routes match" body="Try another name or filter." />
        ) : (
          <Empty icon="route" title="No saved routes" body="Plan a route, open a trail from Discover, or import a GPX file." action={<Button label="Plan a route" compact onPress={() => router.push('/plan')} />} />
        ))}

      {tab === 'done' && (doneShown.length ? doneShown.map((a) => <ActivityRow key={a.id} a={a} />) : <Empty icon={filtered ? 'filter-list' : 'hiking'} title={filtered ? 'No activities match' : 'No completed activities'} body={filtered ? 'Try another name or filter.' : 'Recorded and imported activities show here.'} />)}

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
