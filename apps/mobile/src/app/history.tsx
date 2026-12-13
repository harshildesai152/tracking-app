import { applyFilter, colorForDistance, DEFAULT_FILTER, DISTANCE_BANDS, partColor, isVehicle, joinTracks, splitJoined, type LatLng, type ListFilter, type TrackPoint } from '@tracking/core';
import type { Activity, Repositories } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { FilterBar } from '../components/FilterBar';
import { ReplayBar, useReplay, type ReplayPart } from '../components/ReplayBar';
import { Screen } from '../components/Screen';
import { type MapLine, TrailMap, type TrailMapHandle } from '../components/TrailMap';
import { Button, Chip, Empty, Icon, Segmented, T, ToggleRow } from '../components/ui';
import { relativeDay, useFormat } from '../lib/format';
import { routeFromLine, thinLine } from '../lib/importLine';
import { activityColor } from '../lib/routeColor';
import { activeRouteFrom } from '../lib/routes';
import { session } from '../lib/session';
import { SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';

const kindOf = (a: Activity) => (isVehicle(a.sport) ? a.sport : 'outdoor');

/** Saves a recorded line as a route, or reuses the one saved from it before, then starts navigation. */
async function navigateAlong(repos: Repositories, points: TrackPoint[], name: string, sport: Activity['sport'], joined?: { starts: number[]; names: string[] }, saved?: () => void) {
  if (points.length < 2) throw new Error('This route has no GPS line to follow.');
  const existing = (await repos.routes.list({ limit: 10_000 })).find((r) => r.source === 'recorded' && r.name === name);
  let route = existing ? await repos.routes.get(existing.id) : null;
  if (!route) {
    const id = await repos.routes.create(await routeFromLine(points, { name, sport, source: 'recorded', lookUpElevation: false, joined }));
    route = await repos.routes.get(id);
    saved?.();
  }
  if (!route) throw new Error('The route could not be saved.');
  await session.start(sport, activeRouteFrom(route));
  router.push('/navigate');
}

export default function HistoryScreen() {
  const { repos, settings, setSetting, dataVersion, dataChanged, colors: c } = useApp();
  const f = useFormat();
  const map = useRef<TrailMapHandle>(null);
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [filter, setFilter] = useState<ListFilter>(DEFAULT_FILTER);
  const [tracks, setTracks] = useState<Record<string, TrackPoint[][]>>({});
  const [joining, setJoining] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [flip, setFlip] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    repos.activities.list({ limit: 500 }).then(setActivities);
  }, [repos, dataVersion]);

  const byId = useMemo(() => new Map((activities ?? []).map((a) => [a.id, a])), [activities]);
  const shown = useMemo(() => settings.historyShown.filter((id) => byId.has(id)), [settings.historyShown, byId]);
  const list = useMemo(
    () => applyFilter(activities ?? [], filter, (a) => ({ name: a.name, sport: a.sport, distance: a.distance, gain: a.gain, at: a.startedAt }), kindOf),
    [activities, filter],
  );
  const colorOf = (a: Activity) => (settings.historyColorMode === 'distance' ? colorForDistance(a.distance) : activityColor(a));

  // Load the lines of every route that is switched on or picked for joining.
  const wanted = joining ? order : shown;
  useEffect(() => {
    const missing = wanted.filter((id) => !tracks[id]);
    if (!missing.length) return;
    let live = true;
    Promise.all(missing.map(async (id) => [id, (await repos.activities.segments(id)).filter((s) => s.length > 1)] as const)).then((loaded) => {
      if (live) setTracks((t) => ({ ...t, ...Object.fromEntries(loaded) }));
    });
    return () => {
      live = false;
    };
  }, [wanted, tracks, repos]);

  const joined = useMemo(() => {
    if (!joining || !order.length) return null;
    if (order.some((id) => !tracks[id])) return null;
    return joinTracks(order.map((id) => (tracks[id] ?? []).flat()), flip);
  }, [joining, order, tracks, flip]);

  // The joined line split back into its parts, for playing the timeline.
  const replayParts = useMemo<ReplayPart[]>(() => {
    if (!joined) return [];
    const names = order.filter((id) => (tracks[id] ?? []).flat().length).map((id) => byId.get(id)?.name ?? 'Route');
    return splitJoined(joined.points, joined.starts).map((pts, i) => ({ points: thinLine(pts, 600), color: partColor(i), name: names[i] ?? `Part ${i + 1}` }));
  }, [joined, order, tracks, byId]);
  const replay = useReplay(replayParts);

  const lines = useMemo<MapLine[]>(() => {
    if (joining) {
      // Each picked route gets its own colour, in the order picked, so the parts are easy to tell apart.
      const out: MapLine[] = order.flatMap((id, n) => (byId.get(id) ? (tracks[id] ?? []).map((s, i) => ({ id: `${id}:${i}`, points: thinLine(s, 800), color: partColor(n), width: 5, arrows: true })) : []));
      joined?.connectors.forEach((k, i) => out.push({ id: `gap${i}`, points: [k.from, k.to], color: c.onSurface, width: 3, dashed: true }));
      return out;
    }
    return shown.flatMap((id) => {
      const a = byId.get(id);
      return a ? (tracks[id] ?? []).map((s, i) => ({ id: `${id}:${i}`, points: thinLine(s, 800), color: colorOf(a), width: 4, arrows: true })) : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joining, order, shown, tracks, byId, joined, settings.historyColorMode, c.onSurface]);

  const allPoints = useMemo<LatLng[]>(() => lines.flatMap((l) => l.points), [lines]);
  useEffect(() => {
    if (allPoints.length) {
      const t = setTimeout(() => map.current?.fitTo(allPoints, 40), 250);
      return () => clearTimeout(t);
    }
  }, [allPoints]);

  const setShown = (ids: string[]) => setSetting('historyShown', [...new Set(ids)]);
  const toggle = (id: string, on: boolean) => setShown(on ? [...shown, id] : shown.filter((x) => x !== id));
  const pickForJoin = (id: string) => setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  const navigateAgain = async (a: Activity) => {
    setBusy(a.id);
    try {
      const segs = tracks[a.id] ?? (await repos.activities.segments(a.id));
      await navigateAlong(repos, segs.flat(), a.name, a.sport);
    } catch (e) {
      Alert.alert('Navigation could not start', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const joinedName = () => {
    const names = order.map((id) => byId.get(id)?.name).filter(Boolean);
    return names.length <= 2 ? `${names.join(' + ')}` : `${names[0]} + ${names.length - 1} more`;
  };
  const joinedSport = () => byId.get(order[0] ?? '')?.sport ?? settings.defaultSport;
  const joinedInfo = () => (joined ? { starts: joined.starts, names: order.filter((id) => (tracks[id] ?? []).flat().length).map((id) => byId.get(id)?.name ?? 'Route') } : undefined);

  const saveJoined = async () => {
    if (!joined) return;
    setBusy('join');
    try {
      const id = await repos.routes.create(
        await routeFromLine(joined.points, { name: `Joined: ${joinedName()}`, sport: joinedSport(), source: 'recorded', lookUpElevation: false, joined: joinedInfo() }),
      );
      // Tell every screen that the saved routes changed, so the new route shows in Saved right away.
      dataChanged();
      setJoining(false);
      setOrder([]);
      router.push(`/route/${id}`);
    } catch (e) {
      Alert.alert('Route not saved', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const navigateJoined = async () => {
    if (!joined) return;
    setBusy('join');
    try {
      await navigateAlong(repos, joined.points, `Joined: ${joinedName()}`, joinedSport(), joinedInfo(), dataChanged);
    } catch (e) {
      Alert.alert('Navigation could not start', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const shownDistance = shown.reduce((s, id) => s + (byId.get(id)?.distance ?? 0), 0);

  const footer = joining ? (
    <View style={{ gap: spacing.sm }}>
      {order.length >= 2 && joined ? (
        <>
          <T v="titleMd">{`${order.length} routes joined: ${f.distance(joined.total)}`}</T>
          <T v="bodySm" tone="muted">
            {joined.connectors.length
              ? `${f.distance(joined.trackDistance)} recorded, plus ${f.distance(joined.gapDistance)} of straight links between the end of one route and the start of the next.`
              : 'The routes already meet end to start, so no links were added.'}
          </T>
          <ReplayBar replay={replay} parts={replayParts} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Save as route" kind="outline" icon="bookmark-add" style={{ flex: 1 }} onPress={saveJoined} loading={busy === 'join'} />
            <Button label="Navigate" icon="navigation" style={{ flex: 1 }} onPress={navigateJoined} loading={busy === 'join'} />
          </View>
        </>
      ) : (
        <T tone="muted">{order.length === 1 && joined ? 'Pick one more route to join it to.' : order.length ? 'Loading the routes…' : 'Tap routes in the order you want to join them.'}</T>
      )}
    </View>
  ) : shown.length ? (
    <T v="bodyMd">{`${shown.length} route${shown.length === 1 ? '' : 's'} on the map, ${f.distance(shownDistance)} in all`}</T>
  ) : undefined;

  return (
    <Screen
      title="Route history"
      subtitle="Recorded routes saved on this phone"
      scroll={false}
      footer={footer}
      right={
        <Button
          label={joining ? 'Done' : 'Join routes'}
          kind={joining ? 'primary' : 'tonal'}
          icon={joining ? 'check' : 'merge-type'}
          onPress={() => {
            setJoining((j) => !j);
            setOrder([]);
          }}
        />
      }
    >
      <View style={{ height: 280, backgroundColor: c.surfaceContainer }}>
        <TrailMap
          ref={map}
          showUser={false}
          layers
          initialZoom={11}
          lines={lines}
          pins={
            joined && joined.points.length
              ? [
                  { id: 'a', at: joined.points[0]!, color: c.primary, label: 'Start' },
                  { id: 'b', at: joined.points[joined.points.length - 1]!, color: c.secondary, label: 'End' },
                  ...(replay.here ? [{ id: 'replay', at: replay.here.at, color: replay.color, size: 20, label: 'Replay position' }] : []),
                ]
              : []
          }
        />
        {settings.historyColorMode === 'distance' && !joining ? (
          <View style={[st.legend, { backgroundColor: c.surfaceContainerLowest }]}>
            {DISTANCE_BANDS.map((b) => (
              <View key={b.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[st.swatch, { backgroundColor: b.color }]} />
                <T v="labelSm">{b.label}</T>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.page, gap: spacing.md, paddingBottom: spacing.section * 2 }}>
        {joining ? (
          <ToggleRow title="Turn routes round to fit" subtitle="Follows a route backwards when its end is nearer the last route's end" value={flip} onChange={setFlip} icon="swap-horiz" />
        ) : (
          <Segmented
            options={[
              { key: 'route', label: 'Colour per route', icon: 'palette' },
              { key: 'distance', label: 'Colour by distance', icon: 'straighten' },
            ]}
            value={settings.historyColorMode}
            onChange={(k) => setSetting('historyColorMode', k)}
          />
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          <Chip label="All" selected={filter.kind === 'all'} onPress={() => setFilter({ ...filter, kind: 'all' })} />
          <Chip label="Car" icon="directions-car" selected={filter.kind === 'car'} onPress={() => setFilter({ ...filter, kind: 'car' })} />
          <Chip label="Two-wheeler" icon="two-wheeler" selected={filter.kind === 'two-wheeler'} onPress={() => setFilter({ ...filter, kind: 'two-wheeler' })} />
          <Chip label="On foot and bike" icon="hiking" selected={filter.kind === 'outdoor'} onPress={() => setFilter({ ...filter, kind: 'outdoor' })} />
        </ScrollView>
        {activities?.length ? (
          <FilterBar
            value={filter}
            onChange={setFilter}
            shown={list.length}
            total={activities.length}
            kinds={[
              { key: 'car', label: 'Car' },
              { key: 'two-wheeler', label: 'Two-wheeler' },
              { key: 'outdoor', label: 'On foot and bike' },
            ]}
          />
        ) : null}
        {!joining && list.length ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Show all" kind="outline" icon="visibility" style={{ flex: 1 }} onPress={() => setShown([...shown, ...list.slice(0, 50).map((a) => a.id)])} />
            <Button label="Hide all" kind="outline" icon="visibility-off" style={{ flex: 1 }} onPress={() => setShown(shown.filter((id) => !list.some((a) => a.id === id)))} />
          </View>
        ) : null}

        {activities === null ? (
          <ActivityIndicator color={c.primary} />
) : list.length === 0 && activities.length ? (
          <Empty icon="filter-list" title="Nothing matches" body="Change or clear the filters to see more." action={<Button label="Clear filters" compact onPress={() => setFilter(DEFAULT_FILTER)} />} />
        ) : list.length === 0 ? (
          <Empty icon="route" title="No recorded routes yet" body="Routes you record from the Record tab are kept here, ready to show on the map or follow again." />
        ) : (
          list.map((a) => {
            const info = SPORT_INFO[a.sport];
            const color = colorOf(a);
            const pos = order.indexOf(a.id);
            return (
              <View key={a.id} style={[st.row, { backgroundColor: c.surfaceContainerLowest, borderColor: pos >= 0 ? partColor(pos) : c.outlineVariant }]}>
                <Pressable
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 }}
                  onPress={() => (joining ? pickForJoin(a.id) : router.push(`/activity/${a.id}`))}
                  accessibilityRole="button"
                  accessibilityLabel={joining ? `${pos >= 0 ? 'Remove' : 'Add'} ${a.name} ${pos >= 0 ? 'from' : 'to'} the joined route` : `Open ${a.name}`}
                >
                  {joining ? (
                    <View style={[st.order, { backgroundColor: pos >= 0 ? partColor(pos) : 'transparent', borderColor: pos >= 0 ? partColor(pos) : c.outline }]}>
                      {pos >= 0 ? (
                        <T v="labelLg" style={{ color: '#FFFFFF' }}>
                          {String(pos + 1)}
                        </T>
                      ) : null}
                    </View>
                  ) : (
                    <View style={[st.bar, { backgroundColor: color }]} />
                  )}
                  <View style={[st.icon, { backgroundColor: c.surfaceContainer }]}>
                    <Icon name={info.icon} size={20} color={c.onSurface} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T v="titleMd" numberOfLines={1}>
                      {a.name}
                    </T>
                    <T v="bodySm" tone="muted" numberOfLines={1}>
                      {`${info.short} • ${relativeDay(a.startedAt)} • ${f.distance(a.distance)}`}
                    </T>
                  </View>
                </Pressable>
                {!joining ? (
                  <>
                    <Pressable onPress={() => navigateAgain(a)} disabled={busy !== null} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Navigate ${a.name} again`} style={st.nav}>
                      {busy === a.id ? <ActivityIndicator color={c.primary} /> : <Icon name="navigation" size={22} color={c.primary} />}
                    </Pressable>
                    <Switch
                      value={shown.includes(a.id)}
                      onValueChange={(v) => toggle(a.id, v)}
                      trackColor={{ true: color, false: c.surfaceContainerHighest }}
                      thumbColor="#FFFFFF"
                      accessibilityLabel={`Show ${a.name} on the map`}
                    />
                  </>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  bar: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  order: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  nav: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  legend: { position: 'absolute', left: spacing.sm, bottom: spacing.sm, padding: spacing.sm, borderRadius: radii.md, gap: 4 },
  swatch: { width: 14, height: 4, borderRadius: 2 },
});
