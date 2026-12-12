import { bboxOf, cumulativeDistances, haversine, projectOnLine } from '@tracking/core';
import { OSM_ATTRIBUTION, POI_KINDS, POI_LABEL, poisAlongRoute, type Poi, type PoiKind } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Chip, Empty, ListRow, Notice, T, type IconName } from '../components/ui';
import { useFormat } from '../lib/format';
import { providerContext } from '../lib/providers';
import { useRouteSource } from '../lib/useRouteSource';
import { useApp } from '../state/app';
import { usePlanner } from '../state/planner';

const KINDS: Array<{ kind: PoiKind; icon: IconName }> = [
  { kind: 'water', icon: 'water-drop' },
  { kind: 'shelter', icon: 'home' },
  { kind: 'food', icon: 'restaurant' },
  { kind: 'toilets', icon: 'wc' },
  { kind: 'viewpoint', icon: 'landscape' },
  { kind: 'peak', icon: 'terrain' },
  { kind: 'bike-repair', icon: 'build' },
  { kind: 'transit', icon: 'directions-bus' },
];

export default function PoisScreen() {
  const { routeId } = useLocalSearchParams<{ routeId?: string }>();
  const src = useRouteSource(routeId);
  const { repos, settings } = useApp();
  const planner = usePlanner();
  const f = useFormat();
  const [kinds, setKinds] = useState<PoiKind[]>(['water', 'shelter', 'food']);
  // Every kind is asked for once per route and filtered here, so ticking a kind sends nothing.
  const [allPois, setAllPois] = useState<Poi[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const pts = src.coordinates;
  const routeKey = `${pts.length}:${pts[0]?.lat}:${pts[0]?.lon}:${pts[pts.length - 1]?.lat}:${pts[pts.length - 1]?.lon}`;

  const fromSaved = useCallback(async () => {
    const b = bboxOf(pts);
    if (!b) return [];
    const cum = cumulativeDistances(pts);
    const rows = await repos.cache.placesIn(b, POI_KINDS);
    return rows
      .map((r) => {
        const pr = projectOnLine(r, pts, cum);
        return { id: r.id, kind: r.kind as PoiKind, name: r.name ?? POI_LABEL[r.kind as PoiKind] ?? r.kind, lat: r.lat, lon: r.lon, tags: r.tags, distanceAlong: pr?.distanceAlong, offRoute: pr ? haversine(r, pr.point) : undefined };
      })
      .filter((p) => (p.offRoute ?? 0) <= 300)
      .sort((a, b) => (a.distanceAlong ?? 0) - (b.distanceAlong ?? 0));
  }, [pts, repos]);

  useEffect(() => {
    if (pts.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        if (!settings.allowOnlineServices) throw new Error('Online services are turned off in Settings.');
        const res = await poisAlongRoute(providerContext(), pts, POI_KINDS);
        await repos.cache.putPlaces(res.map((p) => ({ id: p.id, kind: p.kind, name: p.name, lat: p.lat, lon: p.lon, tags: p.tags })));
        if (live) {
          setAllPois(res);
          setFromCache(false);
        }
      } catch (e) {
        const cached = await fromSaved();
        if (live) {
          setError((e as Error).message);
          setAllPois(cached);
          setFromCache(true);
        }
      } finally {
        if (live) setLoading(false);
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // The route is compared by its points, not by the array object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, settings.allowOnlineServices, repos, attempt]);
  const pois = useMemo(() => (allPois ? allPois.filter((p) => kinds.includes(p.kind)) : null), [allPois, kinds]);

  const toggle = (k: PoiKind) => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]));

  if (pts.length < 2) return <Screen title="Along the route">{src.loading ? null : <Empty icon="water-drop" title="No route" body="Plan or open a route first." />}</Screen>;

  return (
    <Screen title="Along the route" subtitle={`${src.name} • within 300 m`}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {KINDS.map(({ kind, icon }) => (
          <Chip key={kind} label={POI_LABEL[kind]} icon={icon} selected={kinds.includes(kind)} onPress={() => toggle(kind)} />
        ))}
      </View>
      {error ? (
        <>
          <Notice tone="warning">{fromCache ? `${error} Showing places saved from earlier searches.` : error}</Notice>
          {settings.allowOnlineServices ? <Button label="Try again" icon="refresh" kind="tonal" onPress={() => setAttempt((n) => n + 1)} loading={loading} /> : null}
        </>
      ) : null}
      {loading ? <T tone="muted">Searching OpenStreetMap…</T> : null}
      {pois && !loading && pois.length === 0 ? <T tone="muted">Nothing of these kinds found along the route.</T> : null}
      {(pois ?? []).map((p) => (
        <ListRow
          key={p.id}
          icon={KINDS.find((k) => k.kind === p.kind)?.icon ?? 'place'}
          title={p.name}
          subtitle={[p.distanceAlong != null ? `At ${f.distance(p.distanceAlong)}` : null, p.offRoute != null ? `${f.distance(p.offRoute)} off route` : null, p.tags.opening_hours ? `Hours: ${p.tags.opening_hours}` : null].filter(Boolean).join(' • ')}
          onPress={
            routeId
              ? undefined
              : () => {
                  planner.insertWaypoint(Math.max(1, planner.waypoints.length - 1), p, p.name);
                }
          }
          right={routeId ? undefined : <T tone="primary">Add stop</T>}
        />
      ))}
      {pois?.length ? (
        <T v="labelSm" tone="muted">
          {`${OSM_ATTRIBUTION}. Opening hours and water quality are not checked; confirm on site.`}
        </T>
      ) : null}
    </Screen>
  );
}
