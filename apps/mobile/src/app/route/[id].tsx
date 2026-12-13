import { lineLength } from '@tracking/core';
import type { SavedRoute } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { CollectionPicker } from '../../components/CollectionPicker';
import { ElevationChart } from '../../components/ElevationChart';
import { ReplayBar, useReplay } from '../../components/ReplayBar';
import { Screen } from '../../components/Screen';
import { SurfaceBar } from '../../components/SurfaceBar';
import { type MapLine, TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, IconButton, Pill, SectionTitle, StatRow, T } from '../../components/ui';
import { WeatherCard } from '../../components/WeatherCard';
import { DIFFICULTY_LABEL, relativeDay, useFormat } from '../../lib/format';
import { joinedParts } from '../../lib/routeColor';
import { activeRouteFrom, savedBreakdown } from '../../lib/routes';
import { session } from '../../lib/session';
import { shareGpx } from '../../lib/share';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';
import { useSession } from '../../state/useSession';

export default function RouteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, colors: c, dataVersion, dataChanged } = useApp();
  const f = useFormat();
  const planner = usePlanner();
  const s = useSession();
  const map = useRef<TrailMapHandle>(null);
  const [r, setR] = useState<SavedRoute | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    repos.routes.get(id).then((x) => {
      setR(x);
      if (x) {
        setName(x.name);
        setDesc(x.description);
      }
    });
  }, [id, repos, dataVersion]);

  useEffect(() => {
    if (r?.coordinates.length) setTimeout(() => map.current?.fitTo(r.coordinates, 40), 300);
  }, [r]);

  const breakdown = useMemo(() => (r ? savedBreakdown(r) : null), [r]);
  // A route saved from joined recordings draws each part in its own colour, with dashed links between them.
  const parts = useMemo(() => (r ? joinedParts(r) : null), [r]);
  const mapLines = useMemo<MapLine[]>(() => {
    if (!r) return [];
    if (!parts) return [{ id: 'r', points: r.coordinates, color: c.primary, width: 5, arrows: true }];
    const out: MapLine[] = parts.map((p, i) => ({ id: `part${i}`, points: p.points, color: p.color, width: 5, arrows: true }));
    parts.forEach((p, i) => {
      const next = parts[i + 1];
      const from = p.points[p.points.length - 1];
      if (next && from && next.points[0]) out.push({ id: `link${i}`, points: [from, next.points[0]], color: c.onSurfaceVariant, width: 3, dashed: true });
    });
    return out;
  }, [r, parts, c.primary, c.onSurfaceVariant]);

  const replay = useReplay(parts ?? []);

  if (r === undefined) return <Screen title="Route">{null}</Screen>;
  if (r === null)
    return (
      <Screen title="Route">
        <Empty icon="route" title="Route not found" body="It may have been deleted." />
      </Screen>
    );

  const start = r.coordinates[0] ?? null;
  const startNav = async () => {
    if (s.activityId) {
      Alert.alert('A recording is running', 'Finish or discard it on the Navigate tab first.');
      return;
    }
    setBusy(true);
    try {
      await session.start(r.sport, activeRouteFrom(r));
      router.push('/navigate');
    } catch (e) {
      Alert.alert('Navigation could not start', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const del = () =>
    Alert.alert(`Delete ${r.name}?`, 'The route is removed from this phone. Activities recorded on it are kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await repos.routes.delete(r.id);
          dataChanged();
          router.back();
        },
      },
    ]);

  const exportGpx = () =>
    shareGpx(
      {
        name: r.name,
        description: r.description,
        tracks: [{ name: r.name, type: r.sport, segments: [r.coordinates] }],
        routes: [],
        waypoints: r.waypoints.filter((w) => w.name).map((w) => ({ lat: w.lat, lon: w.lon, name: w.name })),
      },
      r.name,
    ).catch((e: Error) => Alert.alert('Export failed', e.message));

  return (
    <Screen
      title={editing ? 'Edit details' : r.name}
      subtitle={`${SPORT_INFO[r.sport].label} • ${r.source === 'planned' ? 'Planned' : r.source === 'imported' ? 'Imported' : 'Recorded'} ${relativeDay(r.createdAt)}`}
      right={<IconButton icon="edit" label="Edit name and notes" onPress={() => setEditing((e) => !e)} />}
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Edit route" kind="outline" icon="route" style={{ flex: 1 }} disabled={r.waypoints.length < 2} onPress={() => {
            planner.loadSaved(r);
            router.push('/plan');
          }} />
          <Button label="Start" icon="navigation" style={{ flex: 1 }} onPress={startNav} loading={busy} />
        </View>
      }
    >
      {editing ? (
        <Card style={{ gap: spacing.sm }}>
          <Field label="Name" value={name} onChangeText={setName} />
          <Field label="Notes" value={desc} onChangeText={setDesc} multiline />
          <Button
            label="Save"
            disabled={!name.trim()}
            onPress={async () => {
              await repos.routes.rename(r.id, name.trim(), desc);
              setEditing(false);
              dataChanged();
            }}
          />
        </Card>
      ) : null}

      <View style={{ height: 240, borderRadius: 16, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={start ?? undefined}
          lines={mapLines}
          pins={[
            ...(start ? [{ id: 'a', at: start, color: c.primary, size: 16 }] : []),
            ...(r.coordinates.length > 1 ? [{ id: 'b', at: r.coordinates[r.coordinates.length - 1]!, color: c.secondary, size: 16 }] : []),
            ...(replay.here ? [{ id: 'replay', at: replay.here.at, color: replay.color, size: 20, label: 'Replay position' }] : []),
          ]}
          showUser={false}
        />
      </View>

      {parts ? <ReplayBar replay={replay} parts={parts} /> : null}
      {parts ? (
        <View style={{ gap: spacing.xs }}>
          {parts.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: p.color, alignItems: 'center', justifyContent: 'center' }}>
                <T v="labelSm" style={{ color: '#FFFFFF' }}>
                  {String(i + 1)}
                </T>
              </View>
              <T v="bodyMd" style={{ flex: 1 }} numberOfLines={1}>
                {p.name}
              </T>
              <T v="bodySm" tone="muted">
                {f.distance(lineLength(p.points))}
              </T>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {r.difficulty ? <Pill label={DIFFICULTY_LABEL[r.difficulty]} tone="primary" /> : null}
        {r.completedAt ? <Pill label={`Completed ${relativeDay(r.completedAt)}`} icon="check" tone="tertiary" /> : null}
      </View>
      <StatRow
        items={[
          { label: 'Distance', value: f.distance(r.distance) },
          { label: 'Climb', value: f.elevation(r.gain) },
          { label: 'Descent', value: f.elevation(r.loss) },
          { label: 'Est. time', value: f.duration(r.duration) },
        ]}
      />
      {r.description && !editing ? <T tone="muted">{r.description}</T> : null}

      <SectionTitle>Elevation</SectionTitle>
      <ElevationChart points={r.coordinates} />
      {breakdown?.surfaces.length ? (
        <>
          <SectionTitle>Surfaces</SectionTitle>
          <SurfaceBar items={breakdown.surfaces} />
        </>
      ) : null}
      {breakdown?.wayTypes.length ? (
        <>
          <SectionTitle>Way types</SectionTitle>
          <SurfaceBar items={breakdown.wayTypes} />
        </>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Chip label="Climbs" icon="trending-up" onPress={() => router.push(`/climbs?routeId=${r.id}`)} />
        <Chip label="Water, huts and more" icon="water-drop" onPress={() => router.push(`/pois?routeId=${r.id}`)} />
        <Chip label="Wind and weather" icon="air" onPress={() => router.push(`/weather?routeId=${r.id}`)} />
        <Chip label="Split into days" icon="calendar-month" onPress={() => router.push(`/stages?routeId=${r.id}`)} />
        <Chip label="Save offline" icon="download" onPress={() => router.push(`/offline?routeId=${r.id}`)} />
        <Chip label="Export GPX" icon="ios-share" onPress={exportGpx} />
        <Chip label="Add to collection" icon="folder-open" onPress={() => setPicking((p) => !p)} />
        <Chip
          label="Duplicate"
          icon="content-copy"
          onPress={async () => {
            const nid = await repos.routes.duplicate(r.id);
            dataChanged();
            router.replace(`/route/${nid}`);
          }}
        />
      </View>
      {picking ? (
        <CollectionPicker
          type="route"
          itemId={r.id}
          onDone={(n) => {
            setPicking(false);
            Alert.alert('Added', `${r.name} is now in ${n}.`);
          }}
        />
      ) : null}

      <WeatherCard at={start} title="Weather at the start" />
      <Button label="Delete route" kind="ghost" icon="delete-outline" onPress={del} />
    </Screen>
  );
}
