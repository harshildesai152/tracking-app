import { trimPrivacyZone, type TrackPoint } from '@tracking/core';
import type { Activity, ActivityPhoto, Gear } from '@tracking/db';
import { FITNESS_SPEED_FACTOR } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, View } from 'react-native';
import { CollectionPicker } from '../../components/CollectionPicker';
import { ElevationChart } from '../../components/ElevationChart';
import { Screen } from '../../components/Screen';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, SectionTitle, StatRow, T } from '../../components/ui';
import { relativeDay, useFormat } from '../../lib/format';
import { routeFromLine } from '../../lib/importLine';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { shareGpx } from '../../lib/share';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';

export default function ActivityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, colors: c, settings, dataVersion, dataChanged } = useApp();
  const f = useFormat();
  const map = useRef<TrailMapHandle>(null);
  const [a, setA] = useState<Activity | null | undefined>(undefined);
  const [segments, setSegments] = useState<TrackPoint[][]>([]);
  const [photos, setPhotos] = useState<ActivityPhoto[]>([]);
  const [gear, setGear] = useState<Gear[]>([]);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const x = await repos.activities.get(id);
      setA(x);
      if (!x) return;
      setName(x.name);
      setNotes(x.notes);
      setSegments(await repos.activities.segments(id));
      setPhotos(await repos.activities.photos(id));
      setGear(await repos.gear.list());
    })();
  }, [id, repos, dataVersion]);

  const all = useMemo(() => segments.flat(), [segments]);
  useEffect(() => {
    if (all.length) setTimeout(() => map.current?.fitTo(all, 40), 300);
  }, [all]);

  if (a === undefined) return <Screen title="Activity">{null}</Screen>;
  if (a === null)
    return (
      <Screen title="Activity">
        <Empty icon="hiking" title="Activity not found" body="It may have been deleted." />
      </Screen>
    );

  const dirty = name.trim() !== a.name || notes !== a.notes;
  const shared = trimPrivacyZone(segments, settings.privacyZone);

  const addPhoto = async (source: 'camera' | 'library') => {
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      const last = all[all.length - 1];
      await repos.activities.addPhoto({ activityId: a.id, path, lat: last?.lat ?? null, lon: last?.lon ?? null, takenAt: Date.now(), caption: '' });
      setPhotos(await repos.activities.photos(a.id));
    } catch (e) {
      Alert.alert('Photo not added', (e as Error).message);
    }
  };

  const removePhoto = (p: ActivityPhoto) =>
    Alert.alert('Remove this photo?', 'It is deleted from the app. Copies in your gallery stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await repos.activities.deletePhoto(p.id);
          await deletePhotoFile(p.path);
          setPhotos(await repos.activities.photos(a.id));
        },
      },
    ]);

  const summaryText = `${a.name}: ${SPORT_INFO[a.sport].label.toLowerCase()} of ${f.distance(a.distance)} with ${f.elevation(a.gain)} of climbing in ${f.duration(a.movingTime)}. Recorded with Tracking App.`;

  return (
    <Screen title={a.name} subtitle={`${SPORT_INFO[a.sport].label} • ${relativeDay(a.startedAt)}`}>
      <View style={{ height: 240, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={all[0]}
          lines={segments.map((s, i) => ({ id: `s${i}`, points: s, color: c.secondary, width: 5 }))}
          pins={photos.filter((p) => p.lat != null && p.lon != null).map((p) => ({ id: p.id, at: { lat: p.lat!, lon: p.lon! }, color: c.tertiary, size: 12 }))}
          showUser={false}
        />
      </View>
      <StatRow
        items={[
          { label: 'Distance', value: f.distance(a.distance) },
          { label: 'Moving time', value: f.duration(a.movingTime) },
          { label: 'Climb', value: f.elevation(a.gain) },
        ]}
      />
      <StatRow
        items={[
          { label: 'Avg speed', value: a.sport === 'running' || a.sport === 'hiking' || a.sport === 'walking' ? f.pace(a.averageSpeed) : f.speed(a.averageSpeed) },
          { label: 'Max speed', value: f.speed(a.maxSpeed) },
          { label: 'Total time', value: f.duration(a.elapsed) },
        ]}
      />
      <SectionTitle>Elevation</SectionTitle>
      <ElevationChart points={all} emptyText="No elevation was recorded." />

      <SectionTitle right={<View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <IconButton icon="photo-camera" label="Take a photo" size={36} onPress={() => addPhoto('camera')} />
        <IconButton icon="add-a-photo" label="Add from gallery" size={36} onPress={() => addPhoto('library')} />
      </View>}>Photos</SectionTitle>
      {photos.length ? (
        <ScrollView horizontal contentContainerStyle={{ gap: spacing.sm }}>
          {photos.map((p) => (
            <Pressable key={p.id} onLongPress={() => removePhoto(p)} accessibilityLabel="Photo. Long press to remove.">
              <Image source={{ uri: p.path }} style={{ width: 140, height: 140, borderRadius: radii.md }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <T tone="muted">No photos yet. Long press a photo to remove it.</T>
      )}

      <SectionTitle>Details</SectionTitle>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="How did it go?" />
      {dirty ? (
        <Button
          label="Save changes"
          disabled={!name.trim()}
          onPress={async () => {
            await repos.activities.update(a.id, { name: name.trim(), notes });
            dataChanged();
          }}
        />
      ) : null}

      {gear.length ? (
        <>
          <SectionTitle>Gear used</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Chip label="None" selected={!a.gearId} onPress={() => repos.activities.update(a.id, { gearId: null }).then(dataChanged)} />
            {gear.map((g) => (
              <Chip key={g.id} label={g.name} icon="build" selected={a.gearId === g.id} onPress={() => repos.activities.update(a.id, { gearId: g.id }).then(dataChanged)} />
            ))}
          </View>
        </>
      ) : null}

      <SectionTitle>Share and keep</SectionTitle>
      {settings.privacyZone ? <Notice icon="privacy-tip">Your privacy zone is removed from shared GPX files.</Notice> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip
          label="Share GPX"
          icon="ios-share"
          onPress={() =>
            shareGpx({ name: a.name, time: a.startedAt, tracks: [{ name: a.name, type: a.sport, segments: shared.filter((s) => s.length > 1) }], routes: [], waypoints: [] }, a.name).catch(
              (e: Error) => Alert.alert('Export failed', e.message),
            )
          }
        />
        <Chip label="Share summary" icon="share" onPress={() => Share.share({ message: summaryText })} />
        <Chip label="Add to collection" icon="folder-open" onPress={() => setPicking((p) => !p)} />
        <Chip
          label={busy === 'route' ? 'Saving…' : 'Save as route'}
          icon="route"
          onPress={async () => {
            if (all.length < 2) return;
            setBusy('route');
            try {
              const r = await routeFromLine(all, { name: a.name, sport: a.sport, source: 'recorded', lookUpElevation: false, speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel] });
              const rid = await repos.routes.create(r);
              dataChanged();
              router.push(`/route/${rid}`);
            } finally {
              setBusy(null);
            }
          }}
        />
      </View>
      {picking ? <CollectionPicker type="activity" itemId={a.id} onDone={() => setPicking(false)} /> : null}

      <Card>
        <Button
          label="Delete activity"
          kind="ghost"
          icon="delete-outline"
          onPress={() =>
            Alert.alert(`Delete ${a.name}?`, 'The track, stats and photos are removed from this phone. This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  for (const p of photos) await deletePhotoFile(p.path);
                  await repos.activities.delete(a.id);
                  dataChanged();
                  router.back();
                },
              },
            ])
          }
        />
      </Card>
    </Screen>
  );
}
