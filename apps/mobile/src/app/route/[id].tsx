import { lineLength, NOTE_KIND_LABEL, NOTE_MAX_OFFSET, placeNotes } from '@tracking/core';
import type { RouteNote, SavedRoute } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { CollectionPicker } from '../../components/CollectionPicker';
import { ElevationChart } from '../../components/ElevationChart';
import { ReplayBar, useReplay } from '../../components/ReplayBar';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Sheet } from '../../components/Sheet';
import { SurfaceBar } from '../../components/SurfaceBar';
import { NoteBadge, NoteEditor, type NoteDraft } from '../../components/TrailNotes';
import { type MapLine, TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, ListRow, Notice, Pill, SectionTitle, StatRow, T } from '../../components/ui';
import { WeatherCard } from '../../components/WeatherCard';
import { DIFFICULTY_LABEL, relativeDay, useFormat } from '../../lib/format';
import { joinedParts } from '../../lib/routeColor';
import { activeRouteFrom, savedBreakdown } from '../../lib/routes';
import { session } from '../../lib/session';
import { shareGpx } from '../../lib/share';
import { setOutgoing } from '../../lib/timelineShare';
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
  const [notes, setNotes] = useState<RouteNote[]>([]);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<NoteDraft | null>(null);

  useEffect(() => {
    repos.routes.notes(id).then(setNotes);
  }, [id, repos, dataVersion]);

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
  const placed = useMemo(() => (r ? placeNotes(notes, r.coordinates) : []), [notes, r]);

  const saveNote = async (d: NoteDraft) => {
    if (d.id) await repos.routes.updateNote(d.id, { kind: d.kind, text: d.text });
    else await repos.routes.addNote({ routeId: id, lat: d.at.lat, lon: d.at.lon, kind: d.kind, text: d.text });
    setNotes(await repos.routes.notes(id));
  };
  const deleteNote = async (nid: string) => {
    await repos.routes.deleteNote(nid);
    setNotes(await repos.routes.notes(id));
  };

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

  // The same file as Share GPX file, sent to a friend in the app (added in build 82).
  const routeDoc = () => ({
    name: r.name,
    description: r.description,
    tracks: [{ name: r.name, type: r.sport, segments: [r.coordinates] }],
    routes: [],
    waypoints: [
      ...r.waypoints.filter((w) => w.name).map((w) => ({ lat: w.lat, lon: w.lon, name: w.name })),
      ...notes.map((n) => ({ lat: n.lat, lon: n.lon, name: n.text ? `${NOTE_KIND_LABEL[n.kind]}: ${n.text}` : NOTE_KIND_LABEL[n.kind] })),
    ],
  });
  const sendToFriend = () => {
    setOutgoing({ doc: routeDoc(), kind: 'route', sport: r.sport });
    router.push('/friends');
  };

  const exportGpx = () =>
    shareGpx(
      {
        name: r.name,
        description: r.description,
        tracks: [{ name: r.name, type: r.sport, segments: [r.coordinates] }],
        routes: [],
        waypoints: [
          ...r.waypoints.filter((w) => w.name).map((w) => ({ lat: w.lat, lon: w.lon, name: w.name })),
          ...notes.map((n) => ({ lat: n.lat, lon: n.lon, name: n.text ? `${NOTE_KIND_LABEL[n.kind]}: ${n.text}` : NOTE_KIND_LABEL[n.kind] })),
        ],
      },
      r.name,
    ).catch((e: Error) => Alert.alert('Export failed', e.message));

  return (
    <Screen
      title={editing ? 'Edit details' : r.name}
      subtitle={`${SPORT_INFO[r.sport].label} • ${r.source === 'planned' ? 'Planned' : r.source === 'imported' ? 'Imported' : 'Recorded'} ${relativeDay(r.createdAt)}`}
      right={
        <ActionMenu
          label="Route options"
          title="Route options"
          actions={[
            { key: 'edit', label: editing ? 'Stop editing' : 'Edit name and notes', icon: 'edit', onPress: () => setEditing((e) => !e) },
            {
              key: 'copy',
              label: 'Duplicate',
              icon: 'content-copy',
              hint: 'Make a copy to change without losing this one',
              onPress: async () => {
                const nid = await repos.routes.duplicate(r.id);
                dataChanged();
                router.replace(`/route/${nid}`);
              },
            },
            { key: 'collection', label: 'Add to a collection', icon: 'folder-open', onPress: () => setPicking(true) },
            { key: 'offline', label: 'Save the map offline', icon: 'download', onPress: () => router.push(`/offline?routeId=${r.id}`) },
            { key: 'gpx', label: 'Share GPX file', icon: 'ios-share', onPress: exportGpx },
            { key: 'friend', label: 'Send to a friend', icon: 'send', hint: 'Only the friend you pick can open it', onPress: sendToFriend },
            { key: 'delete', label: 'Delete route', icon: 'delete-outline', danger: true, onPress: del },
          ]}
        />
      }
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

      {placing ? <Notice icon="touch-app">Tap the map where the note goes. Zoom in for a precise spot.</Notice> : null}
      <View style={{ height: placing ? 340 : 240, borderRadius: 16, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={start ?? undefined}
          lines={mapLines}
          onPress={
            placing
              ? (p) => {
                  setPlacing(false);
                  setDraft({ at: p, kind: 'water', text: '' });
                }
              : undefined
          }
          pins={[
            ...placed.map((p) => ({
              id: `note-${p.note.id}`,
              at: p.note,
              color: '#000000',
              label: `${NOTE_KIND_LABEL[p.note.kind]}${p.note.text ? `: ${p.note.text}` : ''}`,
              children: <NoteBadge kind={p.note.kind} size={26} />,
              onPress: () => setDraft({ id: p.note.id, at: p.note, kind: p.note.kind, text: p.note.text }),
            })),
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

      <SectionTitle
        right={<Chip label={placing ? 'Cancel' : 'Add'} icon={placing ? 'close' : 'add-location-alt'} selected={placing} onPress={() => setPlacing((x) => !x)} />}
      >
        Trail notes
      </SectionTitle>
      {placed.length ? (
        placed.map((p) => (
          <Pressable
            key={p.note.id}
            onPress={() => {
              map.current?.centerOn(p.note, 16);
              setDraft({ id: p.note.id, at: p.note, kind: p.note.kind, text: p.note.text });
            }}
            accessibilityRole="button"
            accessibilityLabel={`${NOTE_KIND_LABEL[p.note.kind]} at ${f.distance(p.along)}. ${p.note.text}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 }}
          >
            <NoteBadge kind={p.note.kind} size={32} />
            <View style={{ flex: 1 }}>
              <T v="titleMd">{`${NOTE_KIND_LABEL[p.note.kind]} at ${f.distance(p.along)}`}</T>
              {p.note.text ? (
                <T v="bodySm" tone="muted" numberOfLines={2}>
                  {p.note.text}
                </T>
              ) : null}
              {p.offset > NOTE_MAX_OFFSET ? (
                <T v="bodySm" style={{ color: c.error }}>{`${f.distance(p.offset)} from the route, so it won't be announced`}</T>
              ) : null}
            </View>
          </Pressable>
        ))
      ) : (
        <T tone="muted">Mark water, campsites or hazards. They show and are read out as you get close.</T>
      )}
      <NoteEditor draft={draft} onClose={() => setDraft(null)} onSave={saveNote} onDelete={deleteNote} />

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

      <SettingsGroup title="Look closer">
        <ListRow icon="trending-up" title="Climbs" subtitle="Each climb with its length and steepness" onPress={() => router.push(`/climbs?routeId=${r.id}`)} />
        <ListRow icon="water-drop" title="Water, huts and more" subtitle="Useful places along the way" onPress={() => router.push(`/pois?routeId=${r.id}`)} />
        <ListRow icon="air" title="Wind and weather" subtitle="Forecast along the route" onPress={() => router.push(`/weather?routeId=${r.id}`)} />
        <ListRow icon="calendar-month" title="Split into days" subtitle="Plan a multi-day trip" onPress={() => router.push(`/stages?routeId=${r.id}`)} />
      </SettingsGroup>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add to a collection">
        <CollectionPicker
          type="route"
          itemId={r.id}
          onDone={(n) => {
            setPicking(false);
            Alert.alert('Added', `${r.name} is now in ${n}.`);
          }}
        />
      </Sheet>

      <WeatherCard at={start} title="Weather at the start" />
    </Screen>
  );
}
