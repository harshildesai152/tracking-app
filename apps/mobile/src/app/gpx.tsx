import { parseGpx, primaryLine, lineLength, type GpxDocument, type Sport } from '@tracking/core';
import { FITNESS_SPEED_FACTOR, type Activity, type RouteSummary } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Card, Chip, Field, IconButton, ListRow, Notice, SectionTitle, StatRow, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { routeFromLine } from '../lib/importLine';
import { shareGpx } from '../lib/share';
import { SPORT_INFO, SPORT_ORDER } from '../lib/sports';
import { useApp } from '../state/app';

export default function GpxScreen() {
  const { repos, settings, dataVersion, dataChanged } = useApp();
  const f = useFormat();
  const [doc, setDoc] = useState<GpxDocument | null>(null);
  const [name, setName] = useState('');
  const [sport, setSport] = useState<Sport>(settings.defaultSport);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [acts, setActs] = useState<Activity[]>([]);

  useEffect(() => {
    repos.routes.list({ limit: 20 }).then(setRoutes);
    repos.activities.list({ limit: 20 }).then((a) => setActs(a.filter((x) => x.status === 'finished')));
  }, [repos, dataVersion]);

  const pick = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/gpx+xml', 'application/xml', 'text/xml', 'application/octet-stream', '*/*'], copyToCacheDirectory: true });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    try {
      const text = await FileSystem.readAsStringAsync(asset.uri);
      const d = parseGpx(text);
      if (primaryLine(d).length < 2) throw new Error('This file has no track or route with at least two points.');
      setDoc(d);
      setName(d.name || d.tracks[0]?.name || d.routes[0]?.name || asset.name.replace(/\.gpx$/i, ''));
    } catch (e) {
      setDoc(null);
      setError((e as Error).message);
    }
  };

  const line = doc ? primaryLine(doc) : [];
  const timed = doc ? doc.tracks.some((t) => t.segments.some((s) => s.filter((p) => p.time != null).length > 1)) : false;

  const asRoute = async () => {
    setBusy(true);
    try {
      const r = await routeFromLine(line, { name: name.trim() || 'Imported route', sport, source: 'imported', description: doc?.description, lookUpElevation: settings.allowOnlineServices, speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel] });
      const id = await repos.routes.create(r);
      dataChanged();
      setDoc(null);
      router.push(`/route/${id}`);
    } catch (e) {
      Alert.alert('Import failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const asActivity = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const segments = doc.tracks.flatMap((t) => t.segments).filter((s) => s.length > 1);
      const id = await repos.activities.importFinished({ sport, name: name.trim() || 'Imported activity', segments, notes: doc.description });
      dataChanged();
      setDoc(null);
      router.push(`/activity/${id}`);
    } catch (e) {
      Alert.alert('Import failed', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const exportRoute = async (id: string) => {
    const r = await repos.routes.get(id);
    if (!r) return;
    await shareGpx({ name: r.name, description: r.description, tracks: [{ name: r.name, type: r.sport, segments: [r.coordinates] }], routes: [], waypoints: [] }, r.name).catch((e: Error) => Alert.alert('Export failed', e.message));
  };

  return (
    <Screen title="GPX import and export">
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">Import a GPX file</T>
        <T tone="muted">Open a file from your phone, downloads or another app. It is read on this phone and nothing is uploaded.</T>
        <Button label="Choose GPX file" icon="file-upload" kind="tonal" onPress={pick} />
        {error ? <Notice tone="error">{error}</Notice> : null}
      </Card>

      {doc ? (
        <Card style={{ gap: spacing.md }}>
          <Field label="Name" value={name} onChangeText={setName} />
          <StatRow
            items={[
              { label: 'Distance', value: f.distance(lineLength(line)) },
              { label: 'Points', value: line.length.toLocaleString() },
              { label: 'Waypoints', value: String(doc.waypoints.length) },
            ]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {SPORT_ORDER.map((k) => (
              <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={k === sport} onPress={() => setSport(k)} />
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Save as route" icon="route" style={{ flex: 1 }} onPress={asRoute} loading={busy} />
            <Button label="Save as activity" icon="hiking" kind="outline" style={{ flex: 1 }} onPress={asActivity} disabled={!timed || busy} />
          </View>
          {!timed ? <T v="bodySm" tone="muted">This file has no timestamps, so it can only be saved as a route to follow.</T> : null}
        </Card>
      ) : null}

      <SectionTitle>Export a route</SectionTitle>
      {routes.length === 0 ? <T tone="muted">No saved routes yet.</T> : null}
      {routes.map((r) => (
        <ListRow key={r.id} icon={SPORT_INFO[r.sport].icon} title={r.name} subtitle={f.distance(r.distance)} right={<IconButton icon="ios-share" label={`Share ${r.name} as GPX`} size={32} onPress={() => exportRoute(r.id)} />} />
      ))}
      <SectionTitle>Export an activity</SectionTitle>
      {acts.length === 0 ? <T tone="muted">No activities yet.</T> : null}
      {acts.map((a) => (
        <ListRow key={a.id} icon={SPORT_INFO[a.sport].icon} title={a.name} subtitle={`${f.distance(a.distance)} • open to share with privacy zone removed`} onPress={() => router.push(`/activity/${a.id}`)} />
      ))}
    </Screen>
  );
}
