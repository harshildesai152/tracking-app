import type { LatLng } from '@tracking/core';
import type { SavedPlace } from '@tracking/db';
import { OSM_ATTRIBUTION, searchPlaces, type PlaceResult } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Field, ListRow, Notice, SectionTitle, T } from '../components/ui';
import { currentPosition } from '../lib/location';
import { providerContext } from '../lib/providers';
import { useApp } from '../state/app';
import { usePlanner } from '../state/planner';

export default function SearchScreen() {
  const { target = 'end' } = useLocalSearchParams<{ target?: 'start' | 'end' | 'via' }>();
  const { repos, settings } = useApp();
  const planner = usePlanner();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [near, setNear] = useState<LatLng | null>(null);

  useEffect(() => {
    currentPosition().then(setNear).catch(() => undefined);
  }, []);

  useEffect(() => {
    let live = true;
    (q.trim() ? repos.places.search(q.trim()) : repos.places.list()).then((r) => live && setSaved(r.slice(0, 8)));
    if (!settings.allowOnlineServices || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await searchPlaces(providerContext(ac.signal), q, near ?? planner.waypoints[0]);
        if (live) setResults(r);
      } catch (e) {
        if (live && !ac.signal.aborted) setError((e as Error).message);
      } finally {
        if (live) setLoading(false);
      }
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
      ac.abort();
    };
  }, [q, near, repos, settings.allowOnlineServices, planner.waypoints]);

  const pick = (p: LatLng, name: string) => {
    if (target === 'via') planner.insertWaypoint(Math.max(1, planner.waypoints.length - 1), p, name);
    else planner.setEndpoint(target === 'start' ? 'start' : 'end', p, name);
    if (planner.roundTrip && target !== 'start') planner.setRoundTrip(null);
    router.back();
  };

  return (
    <Screen title={target === 'start' ? 'Choose start' : target === 'via' ? 'Add a stop' : 'Choose destination'}>
      <Field label="Search places" value={q} onChangeText={setQ} placeholder="Town, peak, trailhead, address" autoFocus returnKeyType="search" />
      {settings.homeAddress ? <ListRow icon="home" title="Home" subtitle={settings.homeAddress.label} onPress={() => settings.homeAddress && pick(settings.homeAddress, 'Home')} /> : null}
      {near ? <ListRow icon="my-location" title="My location" subtitle="Use where you are now" onPress={() => pick(near, 'My location')} /> : null}
      {!settings.allowOnlineServices ? <Notice>Online search is turned off in Settings. Only your saved places are searched.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {saved.length ? (
        <View>
          <SectionTitle>Saved places</SectionTitle>
          {saved.map((p) => (
            <ListRow key={p.id} icon="star" iconColor="#C85A17" title={p.name} subtitle={p.notes || p.kind} onPress={() => pick(p, p.name)} />
          ))}
        </View>
      ) : null}
      {loading ? <ActivityIndicator /> : null}
      {results.length ? (
        <View>
          <SectionTitle>Places</SectionTitle>
          {results.map((r) => (
            <ListRow key={r.id} icon="place" title={r.name} subtitle={r.detail || r.kind} onPress={() => pick(r, r.name)} />
          ))}
          <T v="bodySm" tone="muted" style={{ marginTop: spacing.sm }}>
            Search by Photon. {OSM_ATTRIBUTION}
          </T>
        </View>
      ) : q.trim().length >= 2 && !loading && !error && settings.allowOnlineServices ? (
        <T tone="muted">No places found. Try another spelling, or tap the map instead.</T>
      ) : null}
    </Screen>
  );
}
