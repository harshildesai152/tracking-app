import { OfflineManager, type OfflinePack, type OfflinePackStatus } from '@maplibre/maplibre-react-native';
import { bboxOf, countTiles, type BBox } from '@tracking/core';
import type { OfflineRegion } from '@tracking/db';
import { MAP_ATTRIBUTION, MAP_STYLES, OFFLINE_LIMITS } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { InfoTip } from '../components/InfoTip';
import { Screen } from '../components/Screen';
import { TrailMap, type TrailMapHandle } from '../components/TrailMap';
import { Button, Card, Field, IconButton, ListRow, Notice, SectionTitle, T } from '../components/ui';
import { relativeDay } from '../lib/format';
import { useRouteSource } from '../lib/useRouteSource';
import { useApp } from '../state/app';

const PAD = 0.01;
const mb = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

/** Highest zoom (down to 11) that keeps the area under the tile cap, or null if even that is too big. */
function fitZoom(b: BBox, top: number = OFFLINE_LIMITS.maxZoom): { maxZoom: number; tiles: number } | null {
  for (let z: number = top; z >= 11; z--) {
    const tiles = countTiles(b, OFFLINE_LIMITS.minZoom, z);
    if (tiles <= OFFLINE_LIMITS.maxTiles) return { maxZoom: z, tiles };
  }
  return null;
}

export default function OfflineScreen() {
  const { routeId } = useLocalSearchParams<{ routeId?: string }>();
  const src = useRouteSource(routeId);
  const { repos, colors: c, settings, dark } = useApp();
  const map = useRef<TrailMapHandle>(null);
  const [regions, setRegions] = useState<OfflineRegion[]>([]);
  const [packs, setPacks] = useState<Record<string, OfflinePack>>({});
  const [progress, setProgress] = useState<Record<string, OfflinePackStatus>>({});
  const [view, setView] = useState<BBox | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const styleId = settings.offlineStyle !== 'app' ? settings.offlineStyle : settings.mapStyle === 'outdoor' && dark ? 'dark' : settings.mapStyle;
  const styleUrl = MAP_STYLES[styleId].url;

  const reload = useCallback(async () => {
    setRegions(await repos.offline.regions());
    try {
      const all = await OfflineManager.getPacks();
      const byRegion: Record<string, OfflinePack> = {};
      for (const p of all) {
        const rid = typeof p.metadata?.regionId === 'string' ? p.metadata.regionId : null;
        if (rid) byRegion[rid] = p;
      }
      setPacks(byRegion);
      for (const [rid, p] of Object.entries(byRegion)) {
        p.status()
          .then((s) => setProgress((x) => ({ ...x, [rid]: s })))
          .catch(() => {});
      }
    } catch {
      // The offline database is not available until the map module starts.
    }
  }, [repos]);

  useEffect(() => {
    reload();
  }, [reload]);

  const routeBox = useMemo(() => {
    const b = bboxOf(src.coordinates);
    return b ? { west: b.west - PAD, south: b.south - PAD, east: b.east + PAD, north: b.north + PAD } : null;
  }, [src.coordinates]);

  useEffect(() => {
    if (routeId && src.coordinates.length) setTimeout(() => map.current?.fitTo(src.coordinates, 32), 300);
    if (routeId && src.name) setName(src.name);
  }, [routeId, src.coordinates, src.name]);

  const area = routeId ? routeBox : view;
  const top = settings.offlineDetail === 'compact' ? 12 : OFFLINE_LIMITS.maxZoom;
  const fit = area ? fitZoom(area, top) : null;

  const download = async () => {
    if (!area || !fit) return;
    setBusy(true);
    try {
      const regionName = name.trim() || `Area saved ${new Date().toLocaleDateString()}`;
      const rid = await repos.offline.createRegion({ name: regionName, ...area, minZoom: OFFLINE_LIMITS.minZoom, maxZoom: fit.maxZoom, source: 'download', styleUrl });
      await repos.offline.setStatus(rid, 'downloading');
      const pack = await OfflineManager.createPack(
        { mapStyle: styleUrl, bounds: [area.west, area.south, area.east, area.north], minZoom: OFFLINE_LIMITS.minZoom, maxZoom: fit.maxZoom, metadata: { regionId: rid, name: regionName } },
        (_p, s) => {
          setProgress((x) => ({ ...x, [rid]: s }));
          if (s.state === 'complete' || s.percentage >= 100) repos.offline.setStatus(rid, 'complete', s.completedResourceSize).then(reload);
        },
        (_p, err) => {
          repos.offline.setStatus(rid, 'failed').then(reload);
          Alert.alert('Download stopped', err.message);
        },
      );
      setPacks((x) => ({ ...x, [rid]: pack }));
      await reload();
    } catch (e) {
      Alert.alert('Download could not start', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (r: OfflineRegion) =>
    Alert.alert(`Delete ${r.name}?`, 'The downloaded map data is removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const p = packs[r.id];
          if (p) await OfflineManager.deletePack(p.id).catch(() => {});
          await repos.offline.deleteRegion(r.id);
          reload();
        },
      },
    ]);

  const total = regions.reduce((n, r) => n + (progress[r.id]?.completedResourceSize ?? r.bytes), 0);

  return (
    <Screen title="Offline maps" subtitle={`${regions.length} area${regions.length === 1 ? '' : 's'} • ${mb(total)} on this phone`}>
      <View style={{ height: 260, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={src.coordinates[0]}
          lines={src.coordinates.length && routeId ? [{ id: 'r', points: src.coordinates, color: c.primary, width: 4, arrows: true }] : []}
          onRegionChange={(b) => setView({ west: b[0], south: b[1], east: b[2], north: b[3] })}
        />
      </View>
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">{routeId ? `Map around ${src.name || 'this route'}` : 'Download the area shown on the map'}</T>
        {!area ? (
          <T tone="muted">Move the map to the area you need.</T>
        ) : fit ? (
          <T tone="muted">{`${fit.tiles.toLocaleString()} map tiles, zoom ${OFFLINE_LIMITS.minZoom} to ${fit.maxZoom}${fit.maxZoom < top ? ' (less detail to stay within the limit)' : settings.offlineDetail === 'compact' ? ' (space saver, set in Offline map preferences)' : ''}.`}</T>
        ) : (
          <Notice tone="warning">{`This area needs more than ${OFFLINE_LIMITS.maxTiles.toLocaleString()} tiles. Zoom in to a smaller area, or save the route in parts.`}</Notice>
        )}
        <Field label="Name" value={name} onChangeText={setName} placeholder="For example: Lake trails" />
        <Button label="Download" icon="download" onPress={download} disabled={!fit} loading={busy} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <T v="labelSm" tone="muted" style={{ flex: 1 }}>{`Maps from ${MAP_ATTRIBUTION}.`}</T>
          <InfoTip title="Offline maps" size={18}>
            Downloads are capped to be fair to the free map service. Routing and search still need a connection.
          </InfoTip>
        </View>
      </Card>

      <SectionTitle>Saved areas</SectionTitle>
      {regions.length === 0 ? <T tone="muted">No offline areas yet.</T> : null}
      {regions.map((r) => {
        const p = progress[r.id];
        const pct = p ? Math.floor(p.percentage) : r.status === 'complete' ? 100 : 0;
        const label = r.status === 'complete' || pct >= 100 ? `Ready • ${mb(p?.completedResourceSize ?? r.bytes)}` : r.status === 'failed' ? 'Download failed' : `Downloading ${pct}%`;
        return (
          <ListRow
            key={r.id}
            icon={r.status === 'complete' || pct >= 100 ? 'offline-pin' : 'cloud-download'}
            title={r.name}
            subtitle={`${label} • ${relativeDay(r.createdAt)}`}
            right={
              <View style={{ flexDirection: 'row' }}>
                {r.status !== 'complete' && pct < 100 && packs[r.id] ? (
                  <IconButton icon="refresh" label="Resume download" size={32} onPress={() => packs[r.id]?.resume().catch((e: Error) => Alert.alert('Could not resume', e.message))} />
                ) : null}
                <IconButton icon="delete-outline" label={`Delete ${r.name}`} size={32} onPress={() => remove(r)} />
              </View>
            }
          />
        );
      })}
    </Screen>
  );
}
