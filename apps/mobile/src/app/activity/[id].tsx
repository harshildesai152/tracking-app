import { cadence, caloriesBurned, checkSport, countRounds, effortScore, ELEVATION_RULES, groupSplits, haversine, isMotorised, isVehicle, splitGroupSize, STATS_VERSION, trimPrivacyZone, usableMatchedLine, type LatLng, type Sport, type TrackPoint } from '@tracking/core';
import type { Activity, ActivityPhoto, ActivityStop, Gear } from '@tracking/db';
import { defaultName, FITNESS_SPEED_FACTOR } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { CollectionPicker } from '../../components/CollectionPicker';
import { Sheet } from '../../components/Sheet';
import { SportHint, SportSheet } from '../../components/SportPicker';
import { PhotoViewer } from '../../components/PhotoViewer';
import { InfoTip } from '../../components/InfoTip';
import { ProfileChart } from '../../components/ProfileChart';
import { Screen } from '../../components/Screen';
import { Letter } from '../../components/TrackMap';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Card, Chip, Empty, Field, Icon, IconButton, SectionTitle, Segmented, T } from '../../components/ui';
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
import { setOutgoing } from '../../lib/timelineShare';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';
import { autoFixActivity, correctActivityElevation, MATCHABLE, matchActivityToRoads } from '../../lib/trackFixes';
import { animateNext } from '../../components/motion';

type Section = 'route' | 'stops' | 'elevation' | 'pace';

export default function ActivityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, colors: c, settings, setSetting, dataVersion, dataChanged } = useApp();
  const live = useSession();
  const f = useFormat();
  const map = useRef<TrailMapHandle>(null);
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
  // Changing the activity type of a saved activity (added in 0.2.31).
  const [typeSheet, setTypeSheet] = useState(false);
  const [paceCursor, setPaceCursor] = useState<number | null>(null);
  const [showSplits, setShowSplits] = useState(false);
  const [moreStats, setMoreStats] = useState(false);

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
  // A stored road match that covers only part of the track is not drawn: the recording is shown instead.
  const roadLine = useMemo(() => usableMatchedLine(segments, matched), [segments, matched]);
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

  // Wrong-type check on the saved numbers (added in 0.2.31), unless Keep was pressed for this one.
  const sportHint =
    a && a.status === 'finished' && settings.sportCheck && !settings.sportCheckKept.includes(a.id)
      ? checkSport({ sport: a.sport, distance: a.distance, movingTime: a.movingTime, maxSpeed: a.maxSpeed, steps: a.steps })
      : null;

  if (a === undefined) return <Screen title="Activity">{null}</Screen>;
  if (a === null)
    return (
      <Screen title="Activity">
        <Empty icon="hiking" title="Activity not found" body="It may have been deleted." />
      </Screen>
    );

  const info = SPORT_INFO[a.sport];

  // Changes the type and works the numbers out again from the stored points: the line cleaning,
  // moving time, speed or pace, calories and effort all follow the new type. A name the app gave
  // ("Morning walk") follows too; a name you typed stays.
  const changeType = async (to: Sport) => {
    setBusy('type');
    try {
      const patch: { sport: Sport; name?: string } = { sport: to };
      if (a.name === defaultName(a.sport, a.startedAt)) patch.name = defaultName(to, a.startedAt);
      await repos.activities.update(a.id, patch);
      await repos.activities.refreshStats(a.id);
      // A road line made for a walk or drive is wrong for a train or bus, which doesn't follow roads.
      if (to === 'transit' && matched) await repos.activities.setMatchedLine(a.id, null);
      dataChanged();
    } catch (e) {
      Alert.alert('Type not changed', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const keepType = () => void setSetting('sportCheckKept', [a.id, ...settings.sportCheckKept.filter((x) => x !== a.id)].slice(0, 50));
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
  // The same file as Share GPX file, privacy zone left out, sent to a friend in the app (added in build 82).
  const sendToFriend = () => {
    setOutgoing({ doc: { name: a.name, time: a.startedAt, tracks: [{ name: a.name, type: a.sport, segments: shared.filter((s) => s.length > 1) }], routes: [], waypoints: gpxStops }, kind: 'activity', sport: a.sport });
    router.push('/friends');
  };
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
            { key: 'type', label: 'Change activity type', icon: info.icon, hint: `Now ${info.label.toLowerCase()}. Calories, pace and the line are worked out again.`, loading: busy === 'type', onPress: () => setTypeSheet(true) },
            { key: 'card', label: 'Share a picture card', icon: 'image', hint: 'For Instagram, Facebook, chats or your gallery', onPress: () => router.push(`/share-activity?id=${a.id}`) },
            { key: 'gpx', label: 'Share GPX file', icon: 'ios-share', hint: settings.privacyZone ? 'Your privacy zone is left out' : undefined, onPress: shareFile },
            { key: 'friend', label: 'Send to a friend', icon: 'send', hint: settings.privacyZone ? 'Your privacy zone is left out' : 'Only the friend you pick can open it', onPress: sendToFriend },
            { key: 'summary', label: 'Share a summary', icon: 'share', onPress: () => void Share.share({ message: summaryText }) },
            { key: 'collection', label: 'Add to a collection', icon: 'folder-open', onPress: () => setPicking(true) },
            { key: 'route', label: 'Save as a route', icon: 'route', loading: busy === 'route', disabled: all.length < 2, onPress: saveAsRoute },
            canMatch && segments.flat().length > 1 && !matched && settings.allowOnlineServices
              ? { key: 'match', label: 'Match the line to roads', icon: 'alt-route', hint: 'If the line cuts corners or jumps across blocks. Needs the internet.', loading: busy === 'match', onPress: () => void matchRoads() }
              : null,
            roadLine
              ? { key: 'matched', label: a.showMatched ? 'Show the line as recorded' : 'Show the line on roads', icon: 'alt-route', onPress: () => void toggleMatched(!a.showMatched) }
              : null,
            matched ? { key: 'unmatch', label: 'Remove the road line', icon: 'delete-outline', onPress: () => void removeMatched() } : null,
            { key: 'delete', label: 'Delete activity', icon: 'delete-outline', danger: true, onPress: askDelete },
          ]}
        />
      }
    >
      <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        <View style={{ height: 260, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
          <TrailMap
            ref={map}
            initialCenter={first}
            lines={
              a.showMatched && roadLine
                ? roadLine.map((s, i) => ({ id: `m${i}`, points: s, color, width: 5, arrows: true }))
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

        {sportHint ? (
          <SportHint
            hint={sportHint}
            sport={a.sport}
            imperial={f.units === 'imperial'}
            busy={busy === 'type'}
            onChange={(to) => void changeType(to)}
            onOther={() => setTypeSheet(true)}
            onKeep={keepType}
          />
        ) : null}

        <View style={[st.grid, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLow }]}>
          <BigStat label="Moving time" value={clockLabel(a.movingTime)} third />
          <BigStat label="Length" value={f.distance(a.distance)} third />
          <BigStat label={speedSport ? 'Avg speed' : 'Pace'} value={avg} third />
          {moreStats ? (
            <>
              <BigStat label="Elevation gain" value={f.elevation(a.gain)} third />
              {a.steps != null ? <BigStat label="Steps" value={a.steps.toLocaleString()} third /> : null}
              {kcal ? <BigStat label={kcal.defaultWeight ? 'Calories (about)' : 'Calories'} value={`${kcal.kcal.toLocaleString()} kcal`} third /> : null}
            </>
          ) : null}
          <Pressable
            onPress={() => (animateNext(), setMoreStats(!moreStats))}
            accessibilityRole="button"
            accessibilityState={{ expanded: moreStats }}
            style={({ pressed }) => [st.moreStats, { borderTopColor: c.outlineVariant, opacity: pressed ? 0.6 : 1 }]}
          >
            <T v="labelLg" tone="primary">
              {moreStats ? 'Fewer stats' : 'More stats'}
            </T>
            <Icon name={moreStats ? 'expand-less' : 'expand-more'} size={20} color={c.primary} />
          </Pressable>
        </View>

        <Button label="Navigate this track again" icon="navigation" onPress={navigateAgain} loading={busy === 'nav'} disabled={all.length < 2} />

        <Segmented<Section>
          options={[
            { key: 'route', label: 'Overview' },
            ...(stops.length ? [{ key: 'stops' as const, label: `Stops ${stops.length}` }] : []),
            { key: 'elevation', label: 'Height' },
            { key: 'pace', label: speedSport ? 'Speed' : 'Pace' },
          ]}
          value={section}
          onChange={setSection}
        />

        {section === 'route' ? (
          <View style={st.section}>
            {first && last ? (
              <View style={[st.table, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}>
                <PlaceRow letter="A" color={c.primary} text={a.startPlace || 'Start'} time={clock(a.startedAt)} />
                <View style={[st.rule, { backgroundColor: c.outlineVariant }]} />
                <PlaceRow letter="B" color={c.secondary} text={a.endPlace || 'Finish'} time={clock(end)} />
              </View>
            ) : null}
            <View style={[st.table, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <T v="titleMd">More numbers</T>
                <InfoTip title="How these are worked out">
                  {`Moving time counts only while you moved faster than about ${isMotorised(a.sport) ? '5 km/h' : '2 km/h'}.${
                    kcal
                      ? kcal.defaultWeight
                        ? ` Calories are for an average ${f.units === 'imperial' ? '154 lb' : '70 kg'} person. Add your weight in Settings, Body, steps and calories, for your own number.`
                        : ' Calories use your weight, speed and climbing, so they are a close estimate.'
                      : ''
                  } Effort points feed the fitness trend in Analytics.`}
                </InfoTip>
              </View>
              <View>
                <StatLine label="Stopped time" hint="Waiting or resting" value={clockLabel(stopped)} first />
                <StatLine label="Total time" value={clockLabel(a.elapsed)} />
                <StatLine
                  label={speedSport ? 'Average speed with stops' : 'Average pace with stops'}
                  value={a.elapsed > 0 ? speedOrPace(a.distance / (a.elapsed / 1000)) : '–'}
                />
                <StatLine label="Max speed" value={f.speed(a.maxSpeed)} />
                {a.matchedDistance != null ? <StatLine label="Distance on roads" value={f.distance(a.matchedDistance)} /> : null}
                {rounds ? <StatLine label="Rounds of the loop" value={String(rounds.count)} hint={`About ${f.distance(rounds.roundLength)} each`} /> : null}
                {perMinute ? <StatLine label="Steps per minute" value={String(perMinute)} /> : null}
                {!isMotorised(a.sport) ? <StatLine label="Effort points" value={String(Math.round(effortScore(a)))} /> : null}
              </View>
            </View>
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
        ) : null}

        {section === 'stops' && stops.length ? (
          <View style={st.section}>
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

        {section === 'elevation' ? (
          <View style={st.section}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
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
                    Drag the chart to see each point on the map.
                  </T>
                )}
              </View>
              <Chip label="Full map" icon="map" onPress={() => openMap('elevation')} />
            </View>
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
            <View style={[st.grid, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLow }]}>
              <BigStat label="Uphill" value={f.elevation(a.gain)} />
              <BigStat label="Downhill" value={f.elevation(a.loss)} />
              <BigStat label="Highest point" value={a.maxEle != null ? f.elevation(a.maxEle) : '–'} />
              <BigStat label="Lowest point" value={a.minEle != null ? f.elevation(a.minEle) : '–'} />
            </View>
            {a.elevationSource === 'map' ? (
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <T v="bodySm" tone="muted" style={{ flex: 1 }}>
                    Heights from map data
                  </T>
                  <InfoTip title="Elevation">
                    {`Elevation comes from Open-Meteo's elevation model.${a.gain === 0 && a.maxEle != null && a.minEle != null && a.maxEle - a.minEle > 0 ? ` Height changed by only ${f.elevation(a.maxEle - a.minEle)}. Changes under ${ELEVATION_RULES[a.elevationSource].threshold} m are within measuring error, so they add no uphill.` : ''}`}
                  </InfoTip>
                </View>
                <Button label="Use my phone's GPS altitude" icon="undo" kind="outline" onPress={revertElevation} loading={busy === 'ele'} />
              </Card>
            ) : an?.hasElevation && settings.allowOnlineServices ? (
              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <T v="bodySm" tone="muted" style={{ flex: 1 }}>
                    Heights from your phone's GPS
                  </T>
                  <InfoTip title="Elevation">
                    {`A climb counts once it passes ${ELEVATION_RULES[a.elevationSource].threshold} m, and GPS altitude is smoothed so its noise does not add fake climbing. For heights above sea level that match maps, correct them with map data.${a.gain === 0 && a.maxEle != null && a.minEle != null && a.maxEle - a.minEle > 0 ? ` Height changed by only ${f.elevation(a.maxEle - a.minEle)}, which is within ${a.elevationSource === 'gps' ? 'GPS' : 'measuring'} error, so it adds no uphill.` : ''}`}
                  </InfoTip>
                </View>
                <Button label="Correct elevation" icon="terrain" kind="outline" onPress={correctElevation} loading={busy === 'ele'} />
              </Card>
            ) : a.gain === 0 && a.maxEle != null && a.minEle != null && a.maxEle - a.minEle > 0 ? (
              <T v="bodySm" tone="muted">
                {`Height changed by only ${f.elevation(a.maxEle - a.minEle)}, within ${a.elevationSource === 'gps' ? 'GPS' : 'measuring'} error, so no uphill was added.`}
              </T>
            ) : null}
          </View>
        ) : null}

        {section === 'pace' ? (
          <View style={st.section}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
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
              </View>
              <Chip label="Full map" icon="map" onPress={() => openMap('pace')} />
            </View>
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
            {an?.splits.length
              ? (() => {
                  const group = splitGroupSize(an.splits.length);
                  const rows = groupSplits(an.splits, group);
                  const fastest = rows.reduce((m, x) => Math.max(m, x.averageSpeed), 0.0001);
                  const unit = f.units === 'imperial' ? 'mi' : 'km';
                  const label = (s: (typeof rows)[number]) => {
                    const full = s.distance >= group * unitLen - 1;
                    if (group === 1) return full ? String(s.index) : (s.distance / unitLen).toFixed(2);
                    const start = (s.index - 1) * group;
                    const end = full ? String(start + group) : (start + s.distance / unitLen).toFixed(1);
                    return `${start}–${end}`;
                  };
                  return (
                    <View style={[st.table, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLow }]}>
                      <Pressable
                        onPress={() => (animateNext(), setShowSplits((v) => !v))}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: showSplits }}
                        accessibilityLabel={showSplits ? 'Hide splits' : 'Show splits'}
                        style={st.tr}
                      >
                        <T v="titleMd" style={{ flex: 1 }}>
                          Splits
                        </T>
                        <T v="labelMd" tone="muted">
                          {showSplits ? 'Hide' : 'Show splits'}
                        </T>
                        <Icon name={showSplits ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={22} color={c.onSurfaceVariant} />
                      </Pressable>
                      {showSplits ? (
                        <>
                          <View style={st.tr}>
                            <T v="labelMd" tone="muted" style={group === 1 ? st.colKm : st.colRange}>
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
                          {rows.map((s) => (
                            <View key={s.index} style={st.tr}>
                              <T v="bodyMd" style={group === 1 ? st.colKm : st.colRange}>
                                {label(s)}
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
                          ))}
                          <T v="bodySm" tone="muted">
                            {group > 1 ? `Each row covers ${group} ${unit}. ` : ''}
                            {speedSport ? 'Split speed' : 'Split pace'} uses moving time, so stops do not slow it down.
                          </T>
                        </>
                      ) : null}
                    </View>
                  );
                })()
              : null}
          </View>
        ) : null}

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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="lock-outline" size={16} color={c.onSurfaceVariant} />
          <T v="bodySm" tone="muted" style={{ flex: 1 }}>
            Only you can see this.
          </T>
        </View>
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
      <SportSheet
        open={typeSheet}
        onClose={() => setTypeSheet(false)}
        current={a.sport}
        suggest={sportHint?.suggest}
        onPick={(to) => void changeType(to)}
        note="Nothing is deleted. The numbers are worked out again."
      />
      <Sheet open={picking} onClose={() => setPicking(false)} title="Add to a collection">
        <CollectionPicker type="activity" itemId={a.id} onDone={() => setPicking(false)} />
      </Sheet>
      <PhotoViewer photos={viewing?.list ?? []} start={viewing ? viewing.start : null} onClose={() => setViewing(null)} />
    </Screen>
  );
}

function StatLine({ label, value, hint, first }: { label: string; value: string; hint?: string; first?: boolean }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.line, { borderTopColor: c.outlineVariant }, first && { borderTopWidth: 0 }]}>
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

function BigStat({ label, value, third }: { label: string; value: string; third?: boolean }) {
  return (
    <View style={[st.big, third && st.third]}>
      <T v="labelMd" tone="muted" numberOfLines={1}>
        {label}
      </T>
      <T v="headlineSm" numberOfLines={1}>
        {value}
      </T>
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
  third: { width: '33.33%', paddingHorizontal: spacing.md },
  moreStats: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: spacing.sm, marginTop: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth },
  section: { gap: spacing.md },
  effortRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 4 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 32 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  tr: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  colKm: { width: 40 },
  colRange: { width: 64 },
  colPace: { width: 96 },
  colEle: { width: 64, textAlign: 'right' },
  stop: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  stopThumb: { width: 96, height: 96, borderRadius: radii.md },
});
