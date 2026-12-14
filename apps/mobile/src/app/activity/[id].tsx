import { cadence, caloriesBurned, countRounds, effortScore, ELEVATION_RULES, haversine, isVehicle, STATS_VERSION, trimPrivacyZone, type LatLng, type TrackPoint } from '@tracking/core';
import type { Activity, ActivityPhoto, ActivityStop, Gear } from '@tracking/db';
import { FITNESS_SPEED_FACTOR } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { CollectionPicker } from '../../components/CollectionPicker';
import { Sheet } from '../../components/Sheet';
import { PhotoViewer } from '../../components/PhotoViewer';
import { ProfileChart } from '../../components/ProfileChart';
import { Screen } from '../../components/Screen';
import { Letter } from '../../components/TrackMap';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, Icon, IconButton, SectionTitle, Segmented, StatRow, T } from '../../components/ui';
import { trackLines } from '../../lib/trackLines';
import { ACTIVITY_VERB, axisDistance, clockLabel, EFFORT_NAMES, paceLabel, useActivityAnalysis } from '../../lib/activityAnalysis';
import { useFormat } from '../../lib/format';
import { routeFromLine } from '../../lib/importLine';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { stopTitle, useStopPlaces } from '../../lib/places';
import { activityColor } from '../../lib/routeColor';
import { activeRouteFrom } from '../../lib/routes';
import { session } from '../../lib/session';
import { shareGpx } from '../../lib/share';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';
import { autoFixActivity, correctActivityElevation, MATCHABLE, matchActivityToRoads } from '../../lib/trackFixes';

type Section = 'route' | 'stops' | 'elevation' | 'pace';

export default function ActivityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, colors: c, settings, dataVersion, dataChanged } = useApp();
  const live = useSession();
  const f = useFormat();
  const map = useRef<TrailMapHandle>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Record<Section, number>>({ route: 0, stops: 0, elevation: 0, pace: 0 });
  const [a, setA] = useState<Activity | null | undefined>(undefined);
  const [segments, setSegments] = useState<TrackPoint[][]>([]);
  const [photos, setPhotos] = useState<ActivityPhoto[]>([]);
  const [stops, setStops] = useState<ActivityStop[]>([]);
  const [matched, setMatched] = useState<LatLng[][] | null>(null);
  const autoTried = useRef<string | null>(null);
  const [viewing, setViewing] = useState<{ list: ActivityPhoto[]; start: number } | null>(null);
  const [gear, setGear] = useState<Gear[]>([]);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('route');
  const [eleCursor, setEleCursor] = useState<number | null>(null);
  const [paceCursor, setPaceCursor] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      let x = await repos.activities.get(id);
      // Activities saved with older maths are recomputed from their points once.
      if (x && x.status === 'finished' && x.statsVersion < STATS_VERSION) {
        x = (await repos.activities.refreshStats(id)) ?? x;
      }
      setA(x);
      if (!x) return;
      setName(x.name);
      setNotes(x.notes);
      setSegments(await repos.activities.segments(id));
      setMatched(await repos.activities.matchedLine(id));
      setPhotos(await repos.activities.photos(id));
      // Finds stops where the track stood still, once per activity (older activities included).
      setStops(await repos.activities.scanStops(id));
      setGear(await repos.gear.list());
      // Corrections the person turned on in Settings run once, the first time a finished recording opens.
      if (x.status === 'finished' && autoTried.current !== id) {
        autoTried.current = id;
        if (await autoFixActivity(repos, settings, id)) dataChanged();
      }
    })();
  }, [id, repos, dataVersion]);

  const all = useMemo(() => segments.flat(), [segments]);
  const an = useActivityAnalysis(a, segments, f.units);
  // Laps of the same loop, shown once there are at least two.
  const rounds = useMemo(() => {
    const r = an ? countRounds(an.series) : null;
    return r && r.count >= 2 ? r : null;
  }, [an]);
  const stopPlaces = useStopPlaces(stops);
  // Distance along the track where each stop was reached, from the nearest recorded time.
  const stopDistance = useMemo(() => {
    const out: Record<string, number> = {};
    const series = an?.series ?? [];
    for (const st0 of stops) {
      let best: number | undefined;
      let gap = Infinity;
      for (const x of series) {
        if (x.time === undefined) continue;
        const g = Math.abs(x.time - st0.arrivedAt);
        if (g < gap) {
          gap = g;
          best = x.d;
        }
      }
      if (best !== undefined && gap < 15 * 60_000) out[st0.id] = best;
    }
    return out;
  }, [stops, an]);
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

  const info = SPORT_INFO[a.sport];
  const color = activityColor(a);
  const speedSport = an?.speedSport ?? false;
  const avg = speedSport ? f.speed(a.averageSpeed) : f.pace(a.averageSpeed);
  const dirty = name.trim() !== a.name || notes !== a.notes;
  const shared = trimPrivacyZone(segments, settings.privacyZone);
  const first = all[0];
  const last = all[all.length - 1];
  const end = a.endedAt ?? a.startedAt + a.elapsed;
  const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const when = `${new Date(a.startedAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} • ${clock(a.startedAt)} to ${clock(end)}`;
  const cursorIndex = section === 'pace' ? paceCursor : eleCursor;
  const cursorSample = an && cursorIndex != null ? an.series[cursorIndex] : undefined;

  const addPhoto = async (source: 'camera' | 'library') => {
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      await repos.activities.addPhoto({ activityId: a.id, path, lat: last?.lat ?? null, lon: last?.lon ?? null, takenAt: Date.now(), caption: '' });
      setPhotos(await repos.activities.photos(a.id));
    } catch (e) {
      Alert.alert('Photo not added', (e as Error).message);
    }
  };

  const askPhoto = () =>
    Alert.alert('Add a photo', undefined, [
      { text: 'Take a photo', onPress: () => void addPhoto('camera') },
      { text: 'Choose from gallery', onPress: () => void addPhoto('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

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

  const navigateAgain = () => {
    if (live.activityId) {
      Alert.alert('A recording is running', 'Finish or discard it on the Navigate tab first.');
      return;
    }
    if (all.length < 2) return;
    Alert.alert('Navigate this track?', 'Turn-by-turn guidance follows the line you recorded, from its start. A new recording starts with it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start',
        onPress: async () => {
          setBusy('nav');
          try {
            const r = await routeFromLine(all, { name: a.name, sport: a.sport, source: 'recorded', lookUpElevation: false, speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel] });
            await session.start(a.sport, activeRouteFrom({ id: '', name: a.name, coordinates: r.coordinates, maneuvers: r.maneuvers }));
            router.push('/navigate');
          } catch (e) {
            Alert.alert('Navigation could not start', (e as Error).message);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const correctElevation = () =>
    Alert.alert(
      'Correct elevation with map data?',
      "Phone GPS altitude can be tens of metres off. This looks up the ground height of every point from Open-Meteo's elevation model, which means sending this track's positions to Open-Meteo. Your phone's own values are kept, so you can switch back.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Correct',
          onPress: async () => {
            setBusy('ele');
            try {
              await correctActivityElevation(repos, a.id);
              dataChanged();
            } catch (e) {
              Alert.alert('Elevation not corrected', (e as Error).message);
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );

  const revertElevation = async () => {
    setBusy('ele');
    try {
      await repos.activities.revertElevations(a.id);
      dataChanged();
    } finally {
      setBusy(null);
    }
  };

  const canMatch = MATCHABLE.has(a.sport) || isVehicle(a.sport);
  const matchRoads = () =>
    Alert.alert(
      'Match this recording to roads?',
      `Phone GPS can wander or cut corners, most of all in town and between buildings. This sends the recorded positions to the route server set in Settings (${settings.routingServer.replace(/^https?:\/\//, '')}), which snaps them onto the roads and paths you actually used. Your recorded line is kept, so you can switch back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Match',
          onPress: async () => {
            setBusy('match');
            try {
              await matchActivityToRoads(repos, a.id, segments, a.sport, settings.routingServer);
              dataChanged();
            } catch (e) {
              Alert.alert('Not matched to roads', (e as Error).message);
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  const toggleMatched = async (show: boolean) => {
    await repos.activities.showMatchedLine(a.id, show);
    dataChanged();
  };
  const removeMatched = async () => {
    await repos.activities.setMatchedLine(a.id, null);
    dataChanged();
  };
  const stopped = Math.max(0, a.elapsed - a.movingTime);
  const speedOrPace = (v: number) => (speedSport ? f.speed(v) : f.pace(v));

  const jump = (s: Section) => {
    setSection(s);
    scroll.current?.scrollTo({ y: Math.max(0, offsets.current[s] - spacing.md), animated: true });
  };

  // Stops go into shared GPX files as waypoints, except inside the privacy zone.
  const zone = settings.privacyZone;
  const gpxStops = stops
    .filter((x) => !zone || haversine(x, zone) > zone.radius)
    .map((x) => {
      const i = stops.indexOf(x);
      const w: { lat: number; lon: number; time: number; name: string; description?: string; type: string } = { lat: x.lat, lon: x.lon, time: x.arrivedAt, name: stopTitle(x, i, stopPlaces[x.id]), type: 'stop' };
      if (x.note) w.description = x.note;
      return w;
    });
  const summaryText = `${a.name}: ${info.label.toLowerCase()} of ${f.distance(a.distance)} with ${f.elevation(a.gain)} of climbing in ${clockLabel(a.movingTime)}. Recorded with Tracking App.`;
  const placeLine = a.startPlace || a.endPlace ? (a.startPlace && a.endPlace && a.startPlace !== a.endPlace ? `${a.startPlace} to ${a.endPlace}` : a.startPlace || a.endPlace) : null;
  const openMap = (view: 'elevation' | 'pace') => router.push(`/activity/map/${a.id}?view=${view}`);
  const unitLen = f.units === 'imperial' ? 1609.344 : 1000;
  const kcal = caloriesBurned(a, settings.weightKg);
  const perMinute = cadence(a.steps, a.movingTime);

  const shareFile = () =>
    shareGpx({ name: a.name, time: a.startedAt, tracks: [{ name: a.name, type: a.sport, segments: shared.filter((s) => s.length > 1) }], routes: [], waypoints: gpxStops }, a.name).catch((e: Error) =>
      Alert.alert('Export failed', e.message),
    );
  const saveAsRoute = async () => {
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
  };
  const askDelete = () =>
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
    ]);

  return (
    <Screen
      title={a.name}
      subtitle={`${info.label} • ${new Date(a.startedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`}
      scroll={false}
      right={
        <ActionMenu
          title="Activity options"
          actions={[
            { key: 'gpx', label: 'Share GPX file', icon: 'ios-share', hint: settings.privacyZone ? 'Your privacy zone is left out' : undefined, onPress: shareFile },
            { key: 'summary', label: 'Share a summary', icon: 'share', onPress: () => void Share.share({ message: summaryText }) },
            { key: 'collection', label: 'Add to a collection', icon: 'folder-open', onPress: () => setPicking(true) },
            { key: 'route', label: 'Save as a route', icon: 'route', loading: busy === 'route', disabled: all.length < 2, onPress: saveAsRoute },
            { key: 'delete', label: 'Delete activity', icon: 'delete-outline', danger: true, onPress: askDelete },
          ]}
        />
      }
    >
      <ScrollView ref={scroll} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        <View style={{ height: 260, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
          <TrailMap
            ref={map}
            initialCenter={first}
            lines={
              a.showMatched && matched
                ? matched.map((s, i) => ({ id: `m${i}`, points: s, color, width: 5, arrows: true }))
                : trackLines(segments, color, { arrows: true })
            }
            pins={[
              ...photos.filter((p) => !p.stopId && p.lat != null && p.lon != null).map((p) => ({ id: p.id, at: { lat: p.lat!, lon: p.lon! }, color: c.tertiary, size: 12 })),
              ...stops.map((x, i) => ({ id: `stop-${x.id}`, at: x, color: c.tertiary, children: <Letter letter={String(i + 1)} color={c.tertiary} />, onPress: () => router.push(`/stop/${x.id}`) })),
              ...(first ? [{ id: 'a', at: first, color: c.primary, children: <Letter letter="A" color={c.primary} /> }] : []),
              ...(last && all.length > 1 ? [{ id: 'b', at: last, color: c.secondary, children: <Letter letter="B" color={c.secondary} /> }] : []),
              ...(cursorSample ? [{ id: 'cursor', at: cursorSample, color: c.onSurface, size: 16 }] : []),
            ]}
            showUser={false}
          />
          <View style={st.mapButton}>
            <IconButton icon="open-in-full" label="Open the full map with charts" filled size={40} onPress={() => openMap(section === 'pace' ? 'pace' : 'elevation')} />
          </View>
        </View>

        <View style={{ gap: spacing.xs }}>
          <T v="headlineMd">{`You ${ACTIVITY_VERB[a.sport]}.`}</T>
          <T v="bodyMd" tone="muted">
            {when}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
            <View style={[st.chip, { backgroundColor: c.surfaceContainer }]}>
              <Icon name={info.icon} size={16} color={c.onSurface} />
              <T v="labelMd">{info.label}</T>
            </View>
            {rounds ? (
              <View style={[st.chip, { backgroundColor: c.surfaceContainer }]}>
                <Icon name="loop" size={16} color={c.primary} />
                <T v="labelMd">{`${rounds.count} rounds`}</T>
              </View>
            ) : null}
            {placeLine ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
                <Icon name="place" size={16} color={c.onSurfaceVariant} />
                <T v="bodySm" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {placeLine}
                </T>
              </View>
            ) : null}
          </View>
        </View>

        <View style={[st.grid, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLow }]}>
          <BigStat label="Moving time" value={clockLabel(a.movingTime)} />
          <BigStat label="Length" value={f.distance(a.distance)} />
          <BigStat label={speedSport ? 'Avg speed' : 'Pace'} value={avg} />
          <BigStat label="Elevation gain" value={f.elevation(a.gain)} />
          {a.steps != null ? <BigStat label="Steps" value={a.steps.toLocaleString()} /> : null}
          {kcal ? <BigStat label={kcal.defaultWeight ? 'Calories (about)' : 'Calories'} value={`${kcal.kcal.toLocaleString()} kcal`} /> : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="lock-outline" size={18} color={c.onSurfaceVariant} />
          <T v="bodySm" tone="muted" style={{ flex: 1 }}>
            Visibility: only you. Activities stay on this phone unless you share them.
          </T>
        </View>

        <Button label="Navigate this track again" icon="navigation" onPress={navigateAgain} loading={busy === 'nav'} disabled={all.length < 2} />

        <Segmented<Section>
          options={[
            { key: 'route', label: 'Route' },
            ...(stops.length ? [{ key: 'stops' as const, label: `Stops (${stops.length})` }] : []),
            { key: 'elevation', label: 'Elevation' },
            { key: 'pace', label: speedSport ? 'Speed' : 'Pace' },
          ]}
          value={section}
          onChange={jump}
        />

        <View style={st.section} onLayout={(e) => (offsets.current.route = e.nativeEvent.layout.y)}>
          <SectionTitle>Route</SectionTitle>
          {first && last ? (
            <View style={{ gap: spacing.xs }}>
              <PlaceRow letter="A" color={c.primary} text={a.startPlace || 'Start'} time={clock(a.startedAt)} />
              <PlaceRow letter="B" color={c.secondary} text={a.endPlace || 'Finish'} time={clock(end)} />
            </View>
          ) : null}
          <View style={[st.table, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}>
            <T v="titleMd">All stats</T>
            <StatGroup title="Distance and time" note={`Moving time counts only while you moved faster than about ${isVehicle(a.sport) ? '5 km/h' : '2 km/h'}, so waiting or resting is stopped time.`}>
              <StatLine label="Distance" value={f.distance(a.distance)} />
              {a.matchedDistance != null ? <StatLine label="Distance on roads" value={f.distance(a.matchedDistance)} /> : null}
              {rounds ? <StatLine label="Rounds of the loop" value={String(rounds.count)} hint={`About ${f.distance(rounds.roundLength)} each`} /> : null}
              <StatLine label="Moving time" value={clockLabel(a.movingTime)} />
              <StatLine label="Stopped time" value={clockLabel(stopped)} />
              <StatLine label="Total time" value={clockLabel(a.elapsed)} />
            </StatGroup>
            <StatGroup title={speedSport ? 'Speed' : 'Pace and speed'}>
              <StatLine label={speedSport ? 'Average speed' : 'Average pace'} hint="While moving" value={avg} />
              <StatLine
                label={speedSport ? 'Average speed' : 'Average pace'}
                hint="Including stops"
                value={a.elapsed > 0 ? speedOrPace(a.distance / (a.elapsed / 1000)) : '–'}
              />
              <StatLine label="Max speed" value={f.speed(a.maxSpeed)} />
            </StatGroup>
            {a.steps != null || kcal ? (
              <StatGroup
                title="Steps and calories"
                note={
                  kcal
                    ? kcal.defaultWeight
                      ? `Calories are worked out for an average ${f.units === 'imperial' ? '154 lb' : '70 kg'} person from your speed and climbing. Add your weight in Settings, Your body, for your own number.`
                      : 'Calories are worked out from your weight, speed and climbing while moving, so they are a close estimate.'
                    : undefined
                }
              >
                {a.steps != null ? <StatLine label="Steps" hint="From the phone's step sensor" value={a.steps.toLocaleString()} /> : null}
                {perMinute ? <StatLine label="Steps per minute" value={String(perMinute)} /> : null}
                {kcal ? <StatLine label="Calories" value={`${kcal.kcal.toLocaleString()} kcal`} /> : null}
              </StatGroup>
            ) : null}
            <StatGroup
              title="Height"
              note={
                a.gain === 0 && a.maxEle != null && a.minEle != null && a.maxEle - a.minEle > 0
                  ? `Height changed by only ${f.elevation(a.maxEle - a.minEle)}. Changes under ${ELEVATION_RULES[a.elevationSource].threshold} m are within ${a.elevationSource === 'gps' ? 'GPS' : 'measuring'} error, so they add no uphill.`
                  : undefined
              }
            >
              <StatLine label="Uphill" value={f.elevation(a.gain)} />
              <StatLine label="Downhill" value={f.elevation(a.loss)} />
              <StatLine label="Highest point" value={a.maxEle != null ? f.elevation(a.maxEle) : '–'} />
              <StatLine label="Lowest point" value={a.minEle != null ? f.elevation(a.minEle) : '–'} />
            </StatGroup>
            {stops.length || !isVehicle(a.sport) ? (
              <StatGroup
                title="More"
                note={!isVehicle(a.sport) ? 'Effort points are kilometres plus 1 for every 100 m of climbing, a quarter per kilometre on a bike. They feed the fitness trend in Analytics.' : undefined}
              >
                {stops.length ? <StatLine label="Stops" value={String(stops.length)} /> : null}
                {!isVehicle(a.sport) ? <StatLine label="Effort points" value={String(Math.round(effortScore(a)))} /> : null}
              </StatGroup>
            ) : null}
          </View>
          {canMatch && (matched || settings.allowOnlineServices) && segments.flat().length > 1 ? (
            <Card>
              <T v="titleMd">Line on the map</T>
              {matched ? (
                <>
                  <Segmented<'gps' | 'roads'>
                    options={[
                      { key: 'roads', label: 'Matched to roads' },
                      { key: 'gps', label: 'As recorded' },
                    ]}
                    value={a.showMatched ? 'roads' : 'gps'}
                    onChange={(k) => void toggleMatched(k === 'roads')}
                  />
                  <Button label="Remove road line" icon="delete-outline" kind="outline" onPress={removeMatched} />
                </>
              ) : (
                <>
                  <T v="bodySm" tone="muted">
                    If the line cuts corners or jumps across blocks, match it to the roads and paths you used. This needs the internet.
                  </T>
                  <Button label="Match to roads" icon="alt-route" kind="outline" onPress={matchRoads} loading={busy === 'match'} />
                </>
              )}
            </Card>
          ) : null}
          {an?.efforts.length ? (
            <Card>
              <T v="titleMd">Best efforts in this activity</T>
              {an.efforts.map((e) => (
                <View key={e.distance} style={st.effortRow}>
                  <T v="bodyMd" style={{ flex: 1 }}>
                    {EFFORT_NAMES[e.distance] ?? f.distance(e.distance)}
                  </T>
                  <T v="titleMd">{clockLabel(e.time)}</T>
                  <T v="bodySm" tone="muted" style={{ width: 92, textAlign: 'right' }}>
                    {speedSport ? f.speed(e.distance / (e.time / 1000)) : f.pace(e.distance / (e.time / 1000))}
                  </T>
                </View>
              ))}
            </Card>
          ) : null}
        </View>

        {stops.length ? (
          <View style={st.section} onLayout={(e) => (offsets.current.stops = e.nativeEvent.layout.y)}>
            <SectionTitle>{`Stops (${stops.length})`}</SectionTitle>
            {stops.map((x, i) => {
              const own = photos.filter((p) => p.stopId === x.id);
              const stayed = x.leftAt ? x.leftAt - x.arrivedAt : null;
              const place = stopPlaces[x.id] ?? x.place ?? '';
              const title = stopTitle(x, i, place || undefined);
              const parts = [
                `${clock(x.arrivedAt)}${x.leftAt ? ` to ${clock(x.leftAt)}` : ''}`,
                stayed && stayed >= 60_000 ? f.duration(stayed) : null,
                stopDistance[x.id] !== undefined ? `at ${f.distance(stopDistance[x.id]!)}` : null,
              ].filter(Boolean);
              return (
                <Pressable
                  key={x.id}
                  onPress={() => router.push(`/stop/${x.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Stop ${i + 1}, ${title}. Open to add photos or a note.`}
                  style={[st.stop, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <Letter letter={String(i + 1)} color={c.tertiary} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T v="titleMd" numberOfLines={1}>
                        {title}
                      </T>
                      <T v="bodySm" tone="muted" numberOfLines={1}>
                        {parts.join(' • ')}
                      </T>
                    </View>
                    <Icon name="chevron-right" color={c.onSurfaceVariant} />
                  </View>
                  {place && x.name.trim() ? (
                    <T v="bodySm" tone="muted" numberOfLines={1}>
                      {place}
                    </T>
                  ) : null}
                  {x.note ? <T v="bodyMd">{x.note}</T> : null}
                  {own.length ? (
                    <ScrollView horizontal contentContainerStyle={{ gap: spacing.sm }}>
                      {own.map((p, k) => (
                        <Pressable key={p.id} onPress={() => setViewing({ list: own, start: k })} accessibilityLabel={`Photo ${k + 1} at this stop`}>
                          <Image source={{ uri: p.path }} style={st.stopThumb} />
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : (
                    <T v="bodySm" tone="primary">
                      {x.auto ? 'Found where you stayed a while. Tap to add photos.' : 'Tap to add photos.'}
                    </T>
                  )}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={st.section} onLayout={(e) => (offsets.current.elevation = e.nativeEvent.layout.y)}>
          <SectionTitle right={<Chip label="Full map" icon="map" onPress={() => openMap('elevation')} />}>Elevation</SectionTitle>
          {an && eleCursor != null && an.series[eleCursor] ? (
            <CursorLine
              parts={[
                axisDistance(an.series[eleCursor]!.d, f.units),
                an.series[eleCursor]!.ele !== undefined ? f.elevation(an.series[eleCursor]!.ele!) : '–',
                an.series[eleCursor]!.grade !== undefined ? `${Math.round(an.series[eleCursor]!.grade!)}% grade` : '',
              ]}
            />
          ) : (
            <T v="bodySm" tone="muted">
              Drag across the chart to see each point on the map.
            </T>
          )}
          <ProfileChart
            xs={an?.series.map((s) => s.d) ?? []}
            ys={an?.series.map((s) => s.ele) ?? []}
            color={c.primary}
            minSpan={20}
            yFormat={(v) => f.elevation(v)}
            xFormat={(v) => axisDistance(v, f.units)}
            cursor={eleCursor}
            onScrub={(i) => {
              setEleCursor(i);
              setSection('elevation');
            }}
            emptyText="No elevation was recorded."
            label="Elevation along the activity"
          />
          <StatRow
            items={[
              { label: 'Uphill', value: f.elevation(a.gain) },
              { label: 'Downhill', value: f.elevation(a.loss) },
            ]}
          />
          <StatRow
            items={[
              { label: 'Highest point', value: a.maxEle != null ? f.elevation(a.maxEle) : '–' },
              { label: 'Lowest point', value: a.minEle != null ? f.elevation(a.minEle) : '–' },
            ]}
          />
          {a.elevationSource === 'map' ? (
            <Card>
              <T v="bodySm" tone="muted">
                Elevation comes from Open-Meteo's elevation model.
              </T>
              <Button label="Use my phone's GPS altitude" icon="undo" kind="outline" onPress={revertElevation} loading={busy === 'ele'} />
            </Card>
          ) : an?.hasElevation && settings.allowOnlineServices ? (
            <Card>
              <T v="bodySm" tone="muted">
                {`A climb counts once it passes ${ELEVATION_RULES[a.elevationSource].threshold} m, and GPS altitude is smoothed so its noise does not add fake climbing. For heights above sea level that match maps, correct them with map data.`}
              </T>
              <Button label="Correct elevation" icon="terrain" kind="outline" onPress={correctElevation} loading={busy === 'ele'} />
            </Card>
          ) : null}
        </View>

        <View style={st.section} onLayout={(e) => (offsets.current.pace = e.nativeEvent.layout.y)}>
          <SectionTitle right={<Chip label="Full map" icon="map" onPress={() => openMap('pace')} />}>{speedSport ? 'Speed profile' : 'Pace profile'}</SectionTitle>
          {an && paceCursor != null && an.series[paceCursor] ? (
            <CursorLine
              parts={[
                clockLabel(an.series[paceCursor]!.t),
                axisDistance(an.series[paceCursor]!.d, f.units),
                an.movingSpeed[paceCursor] !== undefined ? (speedSport ? f.speed(an.movingSpeed[paceCursor]!) : f.pace(an.movingSpeed[paceCursor]!)) : 'Stopped',
              ]}
            />
          ) : (
            <T v="bodySm" tone="muted">
              {speedSport ? 'Speed over time. Gaps are where you stopped.' : 'Pace over time. Faster is higher. Gaps are where you stopped.'}
            </T>
          )}
          <ProfileChart
            xs={an?.series.map((s) => s.t) ?? []}
            ys={an?.movingSpeed ?? []}
            color={color}
            fill={false}
            minSpan={0.5}
            yFormat={(v) => (speedSport ? `${Math.round(v * (f.units === 'imperial' ? 2.23694 : 3.6))}` : paceLabel(v, f.units))}
            xFormat={(v) => clockLabel(v)}
            cursor={paceCursor}
            onScrub={(i) => {
              setPaceCursor(i);
              setSection('pace');
            }}
            emptyText={an && !an.hasTime ? 'This activity has no times, so pace cannot be shown.' : 'Not enough movement to draw a profile.'}
            label={speedSport ? 'Speed over time' : 'Pace over time'}
          />
          <StatRow
            items={[
              { label: speedSport ? 'Avg speed' : 'Pace', value: avg },
              { label: 'Max speed', value: f.speed(a.maxSpeed) },
              { label: 'Moving time', value: clockLabel(a.movingTime) },
            ]}
          />
          <StatRow
            items={[
              { label: 'Stopped', value: clockLabel(Math.max(0, a.elapsed - a.movingTime)) },
              { label: 'Elapsed time', value: clockLabel(a.elapsed) },
              { label: 'Distance', value: f.distance(a.distance) },
            ]}
          />

          {an?.splits.length ? (
            <View style={[st.table, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLow }]}>
              <T v="titleMd">Splits</T>
              <View style={st.tr}>
                <T v="labelMd" tone="muted" style={st.colKm}>
                  {f.units === 'imperial' ? 'Mile' : 'Km'}
                </T>
                <T v="labelMd" tone="muted" style={st.colPace}>
                  {speedSport ? 'Speed' : 'Pace'}
                </T>
                <View style={{ flex: 1 }} />
                <T v="labelMd" tone="muted" style={st.colEle}>
                  Elev
                </T>
              </View>
              {an.splits.map((s) => {
                const fastest = an.splits.reduce((m, x) => Math.max(m, x.averageSpeed), 0.0001);
                const full = s.distance >= unitLen - 1;
                return (
                  <View key={s.index} style={st.tr}>
                    <T v="bodyMd" style={st.colKm}>
                      {full ? String(s.index) : (s.distance / unitLen).toFixed(2)}
                    </T>
                    <T v="titleMd" style={st.colPace}>
                      {s.averageSpeed > 0 ? (speedSport ? f.speed(s.averageSpeed) : paceLabel(s.averageSpeed, f.units)) : '–'}
                    </T>
                    <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: c.surfaceContainerHigh, overflow: 'hidden' }}>
                      <View style={{ width: `${Math.max(4, (s.averageSpeed / fastest) * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: color }} />
                    </View>
                    <T v="bodySm" tone="muted" style={st.colEle}>
                      {s.elevationChange == null ? '–' : `${s.elevationChange >= 0 ? '+' : '−'}${f.elevation(Math.abs(s.elevationChange))}`}
                    </T>
                  </View>
                );
              })}
              <T v="bodySm" tone="muted">
                Split pace uses moving time, so stops do not slow it down.
              </T>
            </View>
          ) : null}
        </View>

        <SectionTitle right={<Chip label="Add" icon="add-a-photo" onPress={askPhoto} />}>Photos</SectionTitle>
        {photos.length ? (
          <ScrollView horizontal contentContainerStyle={{ gap: spacing.sm }}>
            {photos.map((p, k) => (
              <Pressable key={p.id} onPress={() => setViewing({ list: photos, start: k })} onLongPress={() => removePhoto(p)} accessibilityLabel="Photo. Tap to open, long press to remove.">
                <Image source={{ uri: p.path }} style={{ width: 140, height: 140, borderRadius: radii.md }} />
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <T tone="muted">No photos yet. Photos added at stops show here too.</T>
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

      </ScrollView>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add to a collection">
        <CollectionPicker type="activity" itemId={a.id} onDone={() => setPicking(false)} />
      </Sheet>
      <PhotoViewer photos={viewing?.list ?? []} start={viewing ? viewing.start : null} onClose={() => setViewing(null)} />
    </Screen>
  );
}

function StatLine({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.line, { borderTopColor: c.outlineVariant }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bodyMd">{label}</T>
        {hint ? (
          <T v="bodySm" tone="muted">
            {hint}
          </T>
        ) : null}
      </View>
      <T v="titleMd">{value}</T>
    </View>
  );
}

function StatGroup({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={st.group}>
      <T v="labelMd" tone="muted">
        {title}
      </T>
      <View>{children}</View>
      {note ? (
        <T v="bodySm" tone="muted">
          {note}
        </T>
      ) : null}
    </View>
  );
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.big}>
      <T v="labelMd" tone="muted">
        {label}
      </T>
      <T v="headlineSm">{value}</T>
    </View>
  );
}

function PlaceRow({ letter, color, text, time }: { letter: string; color: string; text: string; time: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Letter letter={letter} color={color} />
      <T v="bodyMd" numberOfLines={1} style={{ flex: 1 }}>
        {text}
      </T>
      <T v="bodySm" tone="muted">
        {time}
      </T>
    </View>
  );
}

function CursorLine({ parts }: { parts: string[] }) {
  return (
    <T v="titleMd" numberOfLines={1}>
      {parts.filter(Boolean).join('  •  ')}
    </T>
  );
}

const st = StyleSheet.create({
  content: { padding: spacing.page, gap: spacing.lg, paddingBottom: spacing.section * 2 },
  mapButton: { position: 'absolute', right: spacing.sm, top: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.base },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.lg, paddingVertical: spacing.sm },
  big: { width: '50%', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: 2 },
  section: { gap: spacing.md },
  effortRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 4 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  group: { gap: spacing.xs, paddingTop: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  tr: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  colKm: { width: 40 },
  colPace: { width: 78 },
  colEle: { width: 64, textAlign: 'right' },
  stop: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  stopThumb: { width: 96, height: 96, borderRadius: radii.md },
});
