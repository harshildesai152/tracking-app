import { formatClock, isVehicle, maneuverAction, type Sport } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { RecordingNotification } from '../../../modules/recording-notification';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LineColorPicker } from '../../components/LineColorPicker';
import { PlanMenu } from '../../components/PlanMenu';
import { Letter } from '../../components/TrackMap';
import { TrailMap, type MapLine, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Icon, IconButton, type IconName, Notice, StatRow, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { currentPosition } from '../../lib/location';
import { MANEUVER_ICON } from '../../lib/maneuverIcon';
import { session } from '../../lib/session';
import { trackLines } from '../../lib/trackLines';
import { OUTDOOR_SPORTS, SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';

export default function NavigateScreen() {
  const s = useSession();
  return s.activityId ? <Recording /> : <Idle />;
}

type Mode = 'car' | 'two-wheeler' | 'outdoor';

/**
 * The grab bar at the top of a bottom panel. Tap it, or swipe down or up on it,
 * to fold the panel away and see the map, or to bring it back.
 */
function SheetHandle({ collapsed, onToggle, label }: { collapsed: boolean; onToggle: (collapsed: boolean) => void; label: string }) {
  const { colors: c } = useApp();
  const latest = useRef({ collapsed, onToggle });
  latest.current = { collapsed, onToggle };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 30 && !latest.current.collapsed) latest.current.onToggle(true);
          else if (g.dy < -30 && latest.current.collapsed) latest.current.onToggle(false);
        },
      }),
    [],
  );
  return (
    <Pressable
      {...pan.panHandlers}
      onPress={() => onToggle(!collapsed)}
      accessibilityRole="button"
      accessibilityLabel={collapsed ? `Show ${label}` : `Hide ${label}`}
      accessibilityState={{ expanded: !collapsed }}
      hitSlop={6}
      style={st.handleArea}
    >
      <View style={[st.grabber, { backgroundColor: c.outlineVariant }]} />
      <Icon name={collapsed ? 'keyboard-arrow-up' : 'keyboard-arrow-down'} size={22} color={c.onSurfaceVariant} />
    </Pressable>
  );
}

const MODES: Array<{ key: Mode; title: string; subtitle: string; icon: IconName }> = [
  { key: 'car', title: 'Car', subtitle: 'Track a drive', icon: 'directions-car' },
  { key: 'two-wheeler', title: 'Two-wheeler', subtitle: 'Track a ride', icon: 'two-wheeler' },
  { key: 'outdoor', title: 'On foot or bike', subtitle: 'Hike, run, cycle', icon: 'hiking' },
];

function Idle() {
  const { colors: c, settings, setSetting } = useApp();
  const insets = useSafeAreaInsets();
  const initial = settings.recordSport ?? settings.defaultSport;
  const [sport, setSport] = useState<Sport>(initial);
  const [lastOutdoor, setLastOutdoor] = useState<Sport>(isVehicle(initial) ? settings.defaultSport : initial);
  const mode: Mode = sport === 'car' || sport === 'two-wheeler' ? sport : 'outdoor';
  const [busy, setBusy] = useState(false);
  const map = useRef<TrailMapHandle>(null);
  const collapsed = settings.navPanelCollapsed;
  const [sheetHeight, setSheetHeight] = useState(0);
  const [menu, setMenu] = useState(false);
  const [colouring, setColouring] = useState(false);

  useEffect(() => {
    currentPosition()
      .then((p) => p && map.current?.centerOn(p, 16))
      .catch(() => {});
  }, []);

  const pick = (s: Sport) => {
    setSport(s);
    if (!isVehicle(s)) setLastOutdoor(s);
    void setSetting('recordSport', s);
  };

  const startLabel = mode === 'car' ? 'Start car tracking' : mode === 'two-wheeler' ? 'Start two-wheeler tracking' : 'Start recording';
  const start = async () => {
    setBusy(true);
    try {
      await session.start(sport, null);
    } catch (e) {
      Alert.alert('Recording could not start', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <TrailMap ref={map} follow="default" compassTop={insets.top + 12} layers />
      <View style={[st.recenter, { top: insets.top + 12, bottom: undefined }]}>
        <IconButton icon="more-vert" label="More options" filled onPress={() => setMenu(true)} />
      </View>
      <PlanMenu
        open={menu}
        onClose={() => setMenu(false)}
        items={[
          { key: 'colour', label: 'Line colour', icon: 'palette', onPress: () => {
            setColouring(true);
            if (collapsed) void setSetting('navPanelCollapsed', false);
          } },
          { key: 'layers', label: 'Map layers', icon: 'layers', onPress: () => router.push('/layers') },
          { key: 'timeline', label: 'Timeline', icon: 'timeline', onPress: () => router.push('/timeline') },
          { key: 'history', label: 'Route history', icon: 'history', onPress: () => router.push('/history') },
          { key: 'saved', label: 'Saved routes', icon: 'bookmarks', onPress: () => router.push('/saved') },
          { key: 'plan', label: 'Plan a route', icon: 'route', onPress: () => router.push('/plan') },
        ]}
      />
      {sheetHeight ? (
        <View style={[st.recenter, { bottom: sheetHeight + spacing.md }]}>
          <IconButton icon="my-location" label="Show where I am" filled onPress={() => currentPosition().then((p) => p && map.current?.centerOn(p, 16)).catch(() => {})} />
        </View>
      ) : null}
      <View
        style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingTop: 0 }]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
      >
        <SheetHandle collapsed={collapsed} onToggle={(v) => void setSetting('navPanelCollapsed', v)} label="tracking options" />
        {collapsed ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={[st.miniIcon, { backgroundColor: c.primaryContainer }]}>
              <Icon name={SPORT_INFO[sport].icon} size={22} color={c.onPrimaryContainer} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="titleMd" numberOfLines={1}>
                {SPORT_INFO[sport].label}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 18, height: 4, borderRadius: 2, backgroundColor: settings.recordLineColor }} />
                <T v="bodySm" tone="muted" numberOfLines={1}>
                  Tap the bar for more options
                </T>
              </View>
            </View>
            <Button label="Start" icon="fiber-manual-record" onPress={start} loading={busy} compact />
          </View>
        ) : (
          <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <T v="titleLg" style={{ flex: 1 }}>
            What are you tracking?
          </T>
          <View style={{ width: 22, height: 6, borderRadius: 3, backgroundColor: settings.recordLineColor }} accessibilityLabel="Line colour" />
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {MODES.map((m) => {
            const on = m.key === mode;
            return (
              <Pressable
                key={m.key}
                onPress={() => pick(m.key === 'outdoor' ? lastOutdoor : m.key)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${m.title}, ${m.subtitle}`}
                style={[st.mode, { backgroundColor: on ? c.primaryContainer : c.surfaceContainer, borderColor: on ? c.primary : 'transparent' }]}
              >
                <Icon name={m.icon} size={24} color={on ? c.onPrimaryContainer : c.onSurfaceVariant} />
                <T v="labelLg" style={{ color: on ? c.onPrimaryContainer : c.onSurface, textAlign: 'center' }}>
                  {m.title}
                </T>
              </Pressable>
            );
          })}
        </View>
        {mode === 'outdoor' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {OUTDOOR_SPORTS.map((k) => (
              <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={k === sport} onPress={() => pick(k)} />
            ))}
          </ScrollView>
        ) : null}
        {colouring ? (
          <LineColorPicker
            value={settings.recordLineColor}
            onChange={(col) => {
              void setSetting('recordLineColor', col);
              setColouring(false);
            }}
          />
        ) : null}
        <Button label={startLabel} icon="fiber-manual-record" onPress={start} loading={busy} />
          </>
        )}
      </View>
    </View>
  );
}

function Recording() {
  const s = useSession();
  const { colors: c, settings, setSetting } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(300);

  // Zoom in on where you are as soon as recording starts, then keep the map on you.
  // The map may still be loading, and the first GPS fix can come a few seconds later, so this runs
  // once a position is known: the last fix, the phone's current position or the first fix, whichever comes first.
  const zoomed = useRef(false);
  const zoomIn = useCallback((p: { lat: number; lon: number }) => {
    if (zoomed.current) return;
    zoomed.current = true;
    const m = map.current;
    if (!m) return;
    m.centerOn(p, 17).then(() => setFollowing(true));
  }, []);
  useEffect(() => {
    const known = session.snapshot.lastFix;
    if (known) zoomIn(known);
    else
      currentPosition().then(
        (p) => p && zoomIn(p),
        () => {},
      );
  }, [zoomIn]);
  useEffect(() => {
    if (s.lastFix) zoomIn(s.lastFix);
  }, [s.lastFix, zoomIn]);
  const rec = s.recording;
  const nav = s.nav;
  const paused = rec?.status === 'paused';

  useEffect(() => {
    if (!settings.keepScreenOn) return;
    activateKeepAwakeAsync('recording').catch(() => {});
    return () => {
      deactivateKeepAwake('recording').catch(() => {});
    };
  }, [settings.keepScreenOn]);

  const lines = useMemo(() => {
    const out: MapLine[] = [];
    if (s.route) out.push({ id: 'route', points: s.route.coordinates, color: c.primary, width: 6 });
    if (rec) out.push(...trackLines(rec.segments, s.lineColor ?? c.secondary, { id: 'track-', arrows: true }));
    return out;
  }, [s.route, rec?.segments, c, s.lineColor]);

  const pins = [
    ...(s.route ? [{ id: 'dest', at: s.route.destination, color: c.secondary, size: 18 }] : []),
    ...s.stops.map((p, i) => ({ id: `stop-${p.id}`, at: p, color: c.tertiary, children: <Letter letter={String(i + 1)} color={c.tertiary} />, onPress: () => router.push(`/stop/${p.id}`) })),
  ];
  const stats = rec?.stats;
  const [adding, setAdding] = useState(false);
  // On Android 16 and later, the timer can show next to the clock; say so once if live updates are off for the app.
  const [liveOff, setLiveOff] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android' || settings.liveUpdateTipClosed) return;
    const t = setTimeout(() => {
      try {
        setLiveOff(RecordingNotification?.liveUpdateStatus() === 'off');
      } catch {
        // Older build without the module.
      }
    }, 4000);
    return () => clearTimeout(t);
  }, [settings.liveUpdateTipClosed]);
  const addStop = async () => {
    setAdding(true);
    try {
      const id = await session.addStop();
      router.push(`/stop/${id}?new=1`);
    } catch (e) {
      Alert.alert('Stop not added', (e as Error).message);
    } finally {
      setAdding(false);
    }
  };
  const speed = s.lastFix?.speed ?? 0;
  const remainingTime =
    nav && stats && stats.averageSpeed > 0.5 ? (nav.remainingDistance / stats.averageSpeed) * 1000 : nav && s.route ? null : null;

  const finish = () =>
    Alert.alert('Finish this activity?', 'It will be saved on this phone.', [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'Finish',
        onPress: async () => {
          setBusy(true);
          try {
            const id = await session.finish();
            if (id) router.replace(`/activity/${id}`);
            else Alert.alert('Nothing to save', 'Fewer than two GPS points were recorded, so no activity was saved.');
          } catch (e) {
            Alert.alert('Could not finish', (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  const discard = () =>
    Alert.alert('Discard this activity?', 'The recorded track will be deleted and cannot be brought back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => session.discard() },
    ]);

  const m = nav?.nextManeuver;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <TrailMap ref={map} lines={lines} pins={pins} initialZoom={17} initialCenter={s.lastFix ?? undefined} follow={following ? 'default' : null} onFollowChange={setFollowing} compassTop={insets.top + 120} layers />

      {s.route ? (
        <View style={[st.banner, { top: insets.top + 8, backgroundColor: nav?.offRoute ? c.error : c.primary }]}>
          {nav?.arrived ? (
            <>
              <Icon name="flag" size={36} color={c.onPrimary} />
              <View style={{ flex: 1 }}>
                <T v="titleLg" tone="onPrimary">
                  You have arrived
                </T>
                <T v="bodySm" tone="onPrimary" numberOfLines={1}>
                  {s.route.name}
                </T>
              </View>
            </>
          ) : nav?.offRoute ? (
            <>
              <Icon name="wrong-location" size={36} color={c.onPrimary} />
              <View style={{ flex: 1 }}>
                <T v="titleLg" tone="onPrimary">
                  {s.rerouting ? 'Finding a new route…' : 'Off route'}
                </T>
                <T v="bodySm" tone="onPrimary">
                  {s.rerouteError ?? `${f.distance(nav.distanceFromRoute)} from the route`}
                </T>
              </View>
            </>
          ) : m ? (
            <>
              <Icon name={MANEUVER_ICON[m.type]} size={40} color={c.onPrimary} />
              <View style={{ flex: 1 }}>
                <T v="headlineSm" tone="onPrimary">
                  {nav?.distanceToNextManeuver != null ? f.distance(nav.distanceToNextManeuver) : ''}
                </T>
                <T v="titleMd" tone="onPrimary" numberOfLines={2}>
                  {m.instruction ?? maneuverAction(m)}
                  {m.wayName && !m.instruction ? ` onto ${m.wayName}` : ''}
                </T>
              </View>
            </>
          ) : (
            <View style={{ flex: 1 }}>
              <T v="titleLg" tone="onPrimary">
                {nav?.arrived ? 'You have arrived' : 'Waiting for GPS…'}
              </T>
              <T v="bodySm" tone="onPrimary" numberOfLines={1}>
                {s.route.name}
              </T>
            </View>
          )}
        </View>
      ) : (
        <View style={[st.banner, { top: insets.top + 8, backgroundColor: c.surfaceContainerLowest }]}>
          <Icon name="fiber-manual-record" color={paused ? c.onSurfaceVariant : c.error} />
          <T v="titleMd" style={{ flex: 1 }}>
            {paused ? 'Paused' : `Recording ${rec ? SPORT_INFO[rec.sport].label.toLowerCase() : ''}`}
          </T>
          {!s.lastFix ? <T tone="muted">Waiting for GPS…</T> : null}
        </View>
      )}

      <View style={[st.recenter, { bottom: sheetHeight + spacing.md + 60 }]}>
        <IconButton icon="layers" label="Map layers" filled onPress={() => router.push('/layers')} />
      </View>
      {!following ? (
        <View style={[st.recenter, { bottom: sheetHeight + spacing.md }]}>
          <IconButton icon="my-location" label="Follow my position" filled onPress={() => {
            if (s.lastFix && map.current) map.current.centerOn(s.lastFix, 17).then(() => setFollowing(true));
            else setFollowing(true);
          }} />
        </View>
      ) : null}

      <View
        style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingTop: 0 }]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
      >
        <SheetHandle collapsed={collapsed} onToggle={setCollapsed} label="recording details" />
        {collapsed ? (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: spacing.md }}>
            <T v="headlineSm">{formatClock(rec?.elapsed ?? 0)}</T>
            <T v="titleMd" tone="muted">
              {nav && s.route ? (nav.arrived ? 'Arrived' : `${f.distance(nav.remainingDistance)} left`) : f.distance(stats?.distance ?? 0)}
            </T>
          </View>
        ) : (
          <>
        <T v="displayLg" style={{ textAlign: 'center' }}>
          {formatClock(rec?.elapsed ?? 0)}
        </T>
        <StatRow
          items={
            nav && s.route
              ? [
                  { label: 'Left', value: nav.arrived ? 'Arrived' : f.distance(nav.remainingDistance) },
                  { label: 'Arrive in', value: nav.arrived ? '–' : remainingTime != null ? f.duration(remainingTime) : '–' },
                  { label: 'Speed', value: f.speed(speed) },
                ]
              : [
                  { label: 'Distance', value: f.distance(stats?.distance ?? 0) },
                  { label: 'Speed', value: f.speed(speed) },
                  { label: 'Climb', value: f.elevation(stats?.elevationGain ?? 0) },
                ]
          }
        />
        {s.lastSpoken && s.route ? (
          <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
            <Icon name="record-voice-over" size={16} color={c.onSurfaceVariant} />
            <T v="bodySm" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {s.lastSpoken}
            </T>
          </View>
        ) : null}
        {s.rerouteError && !nav?.offRoute ? <Notice tone="warning">{s.rerouteError}</Notice> : null}
        {liveOff && !settings.liveUpdateTipClosed ? (
          <View style={{ gap: spacing.xs }}>
            <Notice icon="timer">Live updates are off for this app, so the timer can't show next to the clock.</Notice>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label="Turn on" icon="settings" kind="tonal" compact style={{ flex: 1 }} onPress={() => RecordingNotification?.openLiveUpdateSettings()} />
              <Button label="Not now" kind="ghost" compact style={{ flex: 1 }} onPress={() => setSetting('liveUpdateTipClosed', true)} />
            </View>
          </View>
        ) : null}
          </>
        )}
        <View style={st.controls}>
          <Button label="Add stop" icon="add-location-alt" kind="outline" compact style={{ flex: 1 }} onPress={addStop} loading={adding} accessibilityLabel="Add a stop here, with photos" />
          {s.stops.length ? (
            <Chip label={`${s.stops.length} ${s.stops.length === 1 ? 'stop' : 'stops'}`} icon="place" onPress={() => router.push(`/stop/${s.stops[s.stops.length - 1]!.id}`)} />
          ) : null}
        </View>
        <View style={st.controls}>
          <IconButton icon={s.voice ? 'volume-up' : 'volume-off'} label={s.voice ? 'Mute voice' : 'Turn voice on'} onPress={() => session.setVoice(!s.voice)} />
          <IconButton icon="delete-outline" label="Discard activity" onPress={discard} />
          <Button
            label={paused ? 'Resume' : 'Pause'}
            icon={paused ? 'play-arrow' : 'pause'}
            kind="tonal"
            style={{ flex: 1 }}
            onPress={() => (paused ? session.resume() : session.pause()).catch((e: Error) => Alert.alert('Could not resume', e.message))}
          />
          <Button label="Finish" icon="stop" kind="danger" style={{ flex: 1 }} onPress={finish} loading={busy} />
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.page,
    gap: spacing.md,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  banner: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    borderRadius: radii.lg,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    elevation: 4,
  },
  recenter: { position: 'absolute', right: spacing.md },
  mode: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderRadius: radii.lg, borderWidth: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  handleArea: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: 0, marginBottom: -spacing.xs },
  grabber: { width: 40, height: 4, borderRadius: 2 },
  miniIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
