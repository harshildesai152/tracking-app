import type { LatLng } from '@tracking/core';
import { reverseGeocode, searchPlaces, type PlaceResult } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { HomePin } from '../../components/HomePin';
import { Screen } from '../../components/Screen';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Field, Icon, ListRow, Notice, T } from '../../components/ui';
import { currentPosition } from '../../lib/location';
import { providerContext } from '../../lib/providers';
import { locationIsOn } from '../../lib/useLiveOrHome';
import { useApp } from '../../state/app';

export default function HomeAddressScreen() {
  const { settings, setSetting, colors: c } = useApp();
  const map = useRef<TrailMapHandle>(null);
  const saved = settings.homeAddress;
  const [at, setAt] = useState<LatLng | null>(saved ? { lat: saved.lat, lon: saved.lon } : null);
  const [label, setLabel] = useState(saved?.label ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const online = settings.allowOnlineServices;
  const picked = useRef(false);
  picked.current = at != null;
  // With no home saved yet, the map opens on where you are when location is on, not on Europe.
  const [startAt] = useState<LatLng | undefined>(at ?? settings.lastMapCenter ?? undefined);
  useEffect(() => {
    if (saved) return;
    let alive = true;
    locationIsOn()
      .then((on) => (on ? currentPosition() : null))
      .then((p) => {
        if (alive && p && !picked.current) void map.current?.centerOn(p, 15);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Searches a moment after typing stops.
  useEffect(() => {
    const q = query.trim();
    if (!online || q.length < 3) return setResults([]);
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await searchPlaces(providerContext(), q, at ?? undefined, 6));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, online]);

  const pick = async (p: LatLng, name?: string) => {
    setAt({ lat: p.lat, lon: p.lon });
    map.current?.centerOn(p, 15);
    setResults([]);
    if (name) return setLabel(name);
    setLabel(`${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`);
    if (!online) return;
    try {
      const r = await reverseGeocode(providerContext(), p);
      if (r) setLabel([r.name, r.detail.split(',')[0]].filter(Boolean).join(', '));
    } catch {
      // Keeps the coordinates as the label.
    }
  };

  const useHere = async () => {
    try {
      const p = await currentPosition();
      if (!p) throw new Error('Your position is not available yet.');
      await pick(p);
    } catch (e) {
      Alert.alert('Location unavailable', (e as Error).message);
    }
  };

  // Build 103: saving can't fail quietly any more, and closing the question still leaves the page.
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!at) {
      Alert.alert('Pick your home first', 'Search for the address, tap the map, or use your location.');
      return;
    }
    setSaving(true);
    try {
      await setSetting('homeAddress', { lat: at.lat, lon: at.lon, label: label.trim() || 'Home' });
    } catch (e) {
      setSaving(false);
      Alert.alert('Home not saved', (e as Error)?.message || 'Try again.');
      return;
    }
    setSaving(false);
    const leave = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
    if (!settings.privacyZone) {
      Alert.alert(
        'Home saved. Hide it on shared tracks?',
        'A privacy zone leaves out the part of any track near your home from files and summaries you share.',
        [
          { text: 'Not now', style: 'cancel', onPress: leave },
          { text: 'Add 500 m zone', onPress: () => void setSetting('privacyZone', { lat: at.lat, lon: at.lon, radius: 500 }).finally(leave) },
        ],
        { cancelable: true, onDismiss: leave },
      );
    } else leave();
  };

  return (
    <Screen
      title="Home address"
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {saved ? <Button label="Remove" kind="outline" style={{ flex: 1 }} onPress={() => setSetting('homeAddress', null).then(() => router.back())} /> : null}
          <Button label="Save" style={{ flex: 1 }} loading={saving} disabled={saving} onPress={() => void save()} />
        </View>
      }
    >
      <T>Search for an address or tap a point on the map.</T>
      {online ? (
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Street, area or city" autoCorrect={false} />
      ) : (
        <Notice icon="cloud-off">Address search needs online services, which are off. You can still tap the map or use your location.</Notice>
      )}
      {searching ? <ActivityIndicator color={c.primary} /> : null}
      {results.map((r) => (
        <ListRow key={r.id} icon="place" title={r.name} subtitle={r.detail} onPress={() => pick(r, [r.name, r.detail.split(',')[0]].filter(Boolean).join(', '))} />
      ))}
      <View style={{ height: 300, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap ref={map} initialCenter={startAt} initialZoom={startAt ? (at ? 15 : 13) : 12} onPress={(p) => pick(p)} pins={at ? [{ id: 'home', at, color: c.primary, children: <HomePin color={c.primary} /> }] : []} />
      </View>
      <Chip label="Use my location" icon="my-location" onPress={useHere} />
      {at ? <Field label="Name for this place" value={label} onChangeText={setLabel} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="lock" size={18} color={c.onSurfaceVariant} />
        <T v="bodySm" tone="muted" style={{ flex: 1 }}>
          Only you can see this. It stays on this phone.
        </T>
      </View>
    </Screen>
  );
}
