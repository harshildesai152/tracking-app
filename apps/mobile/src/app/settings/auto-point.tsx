import type { LatLng } from '@tracking/core';
import { reverseGeocode, searchPlaces, type PlaceResult } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Field, Icon, ListRow, Notice, T } from '../../components/ui';
import { syncAutoWatch } from '../../lib/autoRecord';
import { currentPosition } from '../../lib/location';
import { providerContext } from '../../lib/providers';
import { useApp } from '../../state/app';

/** Points on a circle of `radius` metres, to draw the start or end circle on the map. */
function ring(at: LatLng, radius: number): LatLng[] {
  const out: LatLng[] = [];
  const dLat = radius / 111_320;
  const dLon = radius / (111_320 * Math.cos((at.lat * Math.PI) / 180));
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    out.push({ lat: at.lat + dLat * Math.sin(a), lon: at.lon + dLon * Math.cos(a) });
  }
  return out;
}

export default function AutoPointScreen() {
  const { id, which } = useLocalSearchParams<{ id: string; which: 'start' | 'end' }>();
  const { settings, setSetting, colors: c } = useApp();
  const route = settings.autoRoutes.find((r) => r.id === id);
  const saved = route ? (which === 'end' ? route.end : route.start) : null;
  const map = useRef<TrailMapHandle>(null);
  const [at, setAt] = useState<LatLng | null>(saved ? { lat: saved.lat, lon: saved.lon } : null);
  const [label, setLabel] = useState(saved?.label ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const online = settings.allowOnlineServices;
  const home = settings.homeAddress;
  const radius = route?.radius ?? 20;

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

  if (!route) {
    return (
      <Screen title="Choose a point">
        <T tone="muted">This route was deleted.</T>
      </Screen>
    );
  }

  const pick = async (p: LatLng, name?: string) => {
    setAt({ lat: p.lat, lon: p.lon });
    map.current?.centerOn(p, 17);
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

  const save = async () => {
    if (!at) return;
    const point = { ...at, label: label.trim() || (which === 'end' ? 'End' : 'Start') };
    await setSetting(
      'autoRoutes',
      settings.autoRoutes.map((r) => (r.id === route.id ? { ...r, [which === 'end' ? 'end' : 'start']: point } : r)),
    );
    void syncAutoWatch();
    router.back();
  };

  return (
    <Screen title={which === 'end' ? 'End point' : 'Start point'} footer={<Button label="Save point" disabled={!at} onPress={() => void save()} />}>
      <T>Stand at the place and use your location, search for it, or tap the map. The circle shows where recording starts or stops.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label="Use my location" icon="my-location" onPress={() => void useHere()} />
        {home ? <Chip label="Home address" icon="home" onPress={() => void pick(home, home.label)} /> : null}
      </View>
      {online ? (
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Office, street or area" autoCorrect={false} />
      ) : (
        <Notice icon="cloud-off">Search needs online services, which are off. You can still tap the map or use your location.</Notice>
      )}
      {searching ? <ActivityIndicator color={c.primary} /> : null}
      {results.map((r) => (
        <ListRow key={r.id} icon="place" title={r.name} subtitle={r.detail} onPress={() => void pick(r, [r.name, r.detail.split(',')[0]].filter(Boolean).join(', '))} />
      ))}
      <View style={{ height: 300, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={at ?? home ?? undefined}
          initialZoom={at ? 17 : 13}
          onPress={(p) => void pick(p)}
          lines={at ? [{ id: 'circle', points: ring(at, radius), color: c.primary, width: 3 }] : []}
          pins={
            at
              ? [
                  {
                    id: 'point',
                    at,
                    color: c.primary,
                    children: (
                      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.primary, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name={which === 'end' ? 'flag' : 'trip-origin'} size={16} color="#FFFFFF" />
                      </View>
                    ),
                  },
                ]
              : []
          }
        />
      </View>
      {at ? <Field label="Name for this place" value={label} onChangeText={setLabel} /> : null}
      <T v="bodySm" tone="muted">
        Circle size: {radius} m. Change it on the route page.
      </T>
    </Screen>
  );
}
