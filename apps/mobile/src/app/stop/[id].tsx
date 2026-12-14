import type { Activity, ActivityPhoto, ActivityStop } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActionMenu, MenuSheet } from '../../components/ActionMenu';
import { PhotoViewer } from '../../components/PhotoViewer';
import { Screen } from '../../components/Screen';
import { Letter } from '../../components/TrackMap';
import { TrailMap } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, Icon, Notice, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { stopTitle, useStopPlaces } from '../../lib/places';
import { session } from '../../lib/session';
import { useApp } from '../../state/app';

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** One stop of a recording: its place, time, name, note and photos. Used while recording and afterwards. */
export default function StopScreen() {
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const { repos, colors: c, dataChanged } = useApp();
  const f = useFormat();
  const [stop, setStop] = useState<ActivityStop | null | undefined>(undefined);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [index, setIndex] = useState(0);
  const [photos, setPhotos] = useState<ActivityPhoto[]>([]);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [viewing, setViewing] = useState<number | null>(null);
  const [adding, setAdding] = useState<'camera' | 'library' | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const saved = useRef({ name: '', note: '' });
  const latest = useRef({ name: '', note: '' });
  latest.current = { name, note };

  const load = async () => {
    const s = await repos.activities.stop(id);
    setStop(s);
    if (!s) return;
    const [a, all, list] = await Promise.all([repos.activities.get(s.activityId), repos.activities.stops(s.activityId), repos.activities.photos(s.activityId)]);
    setActivity(a);
    setIndex(Math.max(0, all.findIndex((x) => x.id === s.id)));
    setPhotos(list.filter((p) => p.stopId === s.id));
    return s;
  };

  useEffect(() => {
    void load().then((s) => {
      if (!s) return;
      setName(s.name);
      setNote(s.note);
      saved.current = { name: s.name, note: s.note };
    });
    // Saves typed changes when leaving with the back button too.
    return () => {
      const l = latest.current;
      if (l.name !== saved.current.name || l.note !== saved.current.note) {
        void repos.activities.updateStop(id, { name: l.name.trim(), note: l.note }).then(() => {
          dataChanged();
          void session.refreshStops();
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const places = useStopPlaces(stop ? [stop] : []);

  if (stop === undefined) return <Screen title="Stop">{null}</Screen>;
  if (stop === null)
    return (
      <Screen title="Stop">
        <Empty icon="place" title="Stop not found" body="It may have been deleted." />
      </Screen>
    );

  const recording = activity?.status !== 'finished';
  const place = places[stop.id] ?? stop.place ?? '';
  const stayed = stop.leftAt ? stop.leftAt - stop.arrivedAt : null;
  const when = `${new Date(stop.arrivedAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} • ${clock(stop.arrivedAt)}${stop.leftAt ? ` to ${clock(stop.leftAt)}` : ''}${stayed && stayed >= 60_000 ? ` • stayed ${f.duration(stayed)}` : ''}`;

  const save = async () => {
    await repos.activities.updateStop(stop.id, { name: name.trim(), note });
    saved.current = { name, note };
    dataChanged();
    await session.refreshStops();
  };

  const add = async (source: 'camera' | 'library') => {
    setAdding(source);
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      await repos.activities.addPhoto({ activityId: stop.activityId, path, lat: stop.lat, lon: stop.lon, takenAt: Date.now(), caption: '', stopId: stop.id });
      await load();
      dataChanged();
    } catch (e) {
      Alert.alert('Photo not added', (e as Error).message);
    } finally {
      setAdding(null);
    }
  };

  const removePhoto = (photoId: string) => {
    const p = photos.find((x) => x.id === photoId);
    if (!p) return;
    Alert.alert('Remove this photo?', 'It is deleted from the app. Copies in your gallery stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await repos.activities.deletePhoto(p.id);
          await deletePhotoFile(p.path);
          setViewing(null);
          await load();
          dataChanged();
        },
      },
    ]);
  };

  const remove = () =>
    Alert.alert(
      'Delete this stop?',
      photos.length ? `The stop and its ${photos.length === 1 ? 'photo are' : `${photos.length} photos are`} removed from the app. The recorded track stays.` : 'The recorded track stays.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const paths = await repos.activities.deleteStop(stop.id);
            for (const p of paths) await deletePhotoFile(p);
            saved.current = latest.current;
            dataChanged();
            await session.refreshStops();
            router.back();
          },
        },
      ],
    );

  const title = stopTitle({ name, place: stop.place }, index, place || undefined);
  return (
    <Screen
      title={isNew ? 'Stop added' : title}
      subtitle={activity?.name}
      right={<ActionMenu title="Stop" label="Stop options" actions={[{ key: 'delete', label: 'Delete stop', icon: 'delete-outline', danger: true, onPress: remove }]} />}
      footer={
        <Button
          label={recording ? 'Back to recording' : 'Done'}
          icon={recording ? 'fiber-manual-record' : 'check'}
          onPress={async () => {
            await save();
            router.back();
          }}
        />
      }
    >
      {isNew && recording ? <Notice icon="info">Recording keeps going while you add photos and a note.</Notice> : null}
      <View style={{ height: 170, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
        <TrailMap initialCenter={stop} initialZoom={16} pins={[{ id: 'stop', at: stop, color: c.tertiary, children: <Letter letter={String(index + 1)} color={c.tertiary} /> }]} showUser={false} still />
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="schedule" size={16} color={c.onSurfaceVariant} />
          <T v="bodyMd">{when}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="place" size={16} color={c.onSurfaceVariant} />
          <T v="bodyMd" tone={place ? undefined : 'muted'} style={{ flex: 1 }}>
            {place || `${stop.lat.toFixed(5)}, ${stop.lon.toFixed(5)}`}
          </T>
        </View>
        {stop.auto ? (
          <T v="bodySm" tone="muted">
            Found because you stayed in one spot for a while.
          </T>
        ) : null}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T v="titleMd" style={{ flex: 1 }}>
            {photos.length ? `Photos (${photos.length})` : 'Photos'}
          </T>
          <Chip label={adding ? 'Adding…' : 'Add'} icon="add-a-photo" onPress={() => setPhotoMenu(true)} />
        </View>
        {photos.length ? (
          <ScrollView horizontal contentContainerStyle={{ gap: spacing.sm }}>
            {photos.map((p, i) => (
              <Pressable key={p.id} onPress={() => setViewing(i)} onLongPress={() => removePhoto(p.id)} accessibilityLabel={`Photo ${i + 1}. Tap to open, long press to remove.`}>
                <Image source={{ uri: p.path }} style={st.thumb} />
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <T tone="muted">No photos at this stop yet.</T>
        )}
      </Card>
      <MenuSheet
        open={photoMenu}
        onClose={() => setPhotoMenu(false)}
        title="Add a photo"
        actions={[
          { key: 'camera', label: 'Take a photo', icon: 'photo-camera', onPress: () => void add('camera') },
          { key: 'library', label: 'Choose from the gallery', icon: 'photo-library', onPress: () => void add('library') },
        ]}
      />

      <Field label="Name" value={name} onChangeText={setName} placeholder={place || `Stop ${index + 1}`} />
      <Field label="Note" value={note} onChangeText={setNote} multiline placeholder="What is here?" />

      <PhotoViewer photos={photos} start={viewing} onClose={() => setViewing(null)} onDelete={removePhoto} />
    </Screen>
  );
}

const st = StyleSheet.create({
  thumb: { width: 120, height: 120, borderRadius: radii.md },
});
