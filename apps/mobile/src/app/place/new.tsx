import type { LatLng } from '@tracking/core';
import type { SavedPlace } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { ActionMenu, MenuSheet } from '../../components/ActionMenu';
import { CollectionPicker } from '../../components/CollectionPicker';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Field, T } from '../../components/ui';
import { currentPosition } from '../../lib/location';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';

const KINDS = ['viewpoint', 'parking', 'hut', 'water', 'campsite', 'cafe', 'other'];

export default function PlaceEditor() {
  const { id, lat, lon } = useLocalSearchParams<{ id?: string; lat?: string; lon?: string }>();
  const { repos, colors: c, dataChanged } = useApp();
  const planner = usePlanner();
  const map = useRef<TrailMapHandle>(null);
  const [place, setPlace] = useState<SavedPlace | null>(null);
  const [at, setAt] = useState<LatLng | null>(lat && lon ? { lat: Number(lat), lon: Number(lon) } : null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('viewpoint');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);

  useEffect(() => {
    if (id) {
      repos.places.get(id).then((p) => {
        if (!p) return;
        setPlace(p);
        setAt({ lat: p.lat, lon: p.lon });
        setName(p.name);
        setKind(p.kind);
        setNotes(p.notes);
        setPhoto(p.photoPath);
        setTimeout(() => map.current?.centerOn(p, 15), 300);
      });
    } else if (!at) {
      currentPosition()
        .then((p) => {
          if (!p) return;
          setAt({ lat: p.lat, lon: p.lon });
          map.current?.centerOn(p, 15);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, repos]);

  const save = async () => {
    if (!at) return;
    if (place) await repos.places.update(place.id, { name: name.trim(), kind, notes, photoPath: photo });
    else await repos.places.create({ name: name.trim(), kind, notes, lat: at.lat, lon: at.lon, photoPath: photo });
    dataChanged();
    router.back();
  };

  const addPhoto = async (source: 'camera' | 'library') => {
    try {
      const p = await pickPhoto(source);
      if (p) setPhoto(p);
    } catch (e) {
      Alert.alert('Photo not added', (e as Error).message);
    }
  };

  const askDelete = () =>
    place &&
    Alert.alert(`Delete ${place.name}?`, 'It is removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (place.photoPath) await deletePhotoFile(place.photoPath);
          await repos.places.delete(place.id);
          dataChanged();
          router.back();
        },
      },
    ]);

  return (
    <Screen
      title={place ? place.name : 'Save a place'}
      right={
        place ? (
          <ActionMenu
            title={place.name}
            label="Place options"
            actions={[
              {
                key: 'plan',
                label: 'Plan a route here',
                icon: 'route',
                onPress: () => {
                  planner.setEndpoint('end', place, place.name);
                  router.push('/plan');
                },
              },
              { key: 'collection', label: 'Add to a collection', icon: 'folder-open', onPress: () => setPicking(true) },
              { key: 'delete', label: 'Delete place', icon: 'delete-outline', danger: true, onPress: () => void askDelete() },
            ]}
          />
        ) : undefined
      }
      footer={<Button label={place ? 'Save changes' : 'Save place'} onPress={save} disabled={!at || !name.trim()} />}
    >
      <View style={{ height: 220, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap ref={map} initialCenter={at ?? undefined} initialZoom={15} onPress={place ? undefined : setAt} pins={at ? [{ id: 'p', at, color: c.secondary, size: 18 }] : []} />
      </View>
      <T v="bodySm" tone="muted">{at ? `${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}${place ? '' : ' • tap the map to move it'}` : 'Finding your position… or tap the map.'}</T>
      <Field label="Name" value={name} onChangeText={setName} placeholder="For example: Sunset viewpoint" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {KINDS.map((k) => (
          <Chip key={k} label={k[0]!.toUpperCase() + k.slice(1)} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="What makes it worth a visit?" />
      {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 200, borderRadius: radii.md }} /> : null}
      <Button label={photo ? 'Change photo' : 'Add a photo'} icon="add-a-photo" kind="outline" onPress={() => setPhotoMenu(true)} />
      {place ? (
        <Sheet open={picking} onClose={() => setPicking(false)} title="Add to a collection">
          <CollectionPicker type="place" itemId={place.id} onDone={() => setPicking(false)} />
        </Sheet>
      ) : null}
      <MenuSheet
        open={photoMenu}
        onClose={() => setPhotoMenu(false)}
        title={photo ? 'Change the photo' : 'Add a photo'}
        actions={[
          { key: 'camera', label: 'Take a photo', icon: 'photo-camera', onPress: () => void addPhoto('camera') },
          { key: 'library', label: 'Choose from the gallery', icon: 'photo-library', onPress: () => void addPhoto('library') },
        ]}
      />
    </Screen>
  );
}
