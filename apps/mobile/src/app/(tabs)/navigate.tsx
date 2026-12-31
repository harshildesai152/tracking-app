import { caloriesBurned, formatClock, maneuverAction, NOTE_KIND_LABEL, type Sport } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import * as Battery from 'expo-battery';
import * as IntentLauncher from 'expo-intent-launcher';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Modal, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { RecordingNotification } from '../../../modules/recording-notification';
import { GroupAlertNotice } from '../../components/GroupAlertNotice';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuSheet } from '../../components/ActionMenu';
import { InfoTip } from '../../components/InfoTip';
import { HomePin } from '../../components/HomePin';
import { SportHint, SportSheet } from '../../components/SportPicker';
import { useChartColors } from '../../components/Charts';
import { LineColorPicker } from '../../components/LineColorPicker';
import { Letter } from '../../components/TrackMap';
import { TrailMap, type MapLine, type TrailMapHandle } from '../../components/TrailMap';
import { NoteBadge, NoteEditor, type NoteDraft } from '../../components/TrailNotes';
import { Button, Chip, Icon, IconButton, type IconName, Notice, StatRow, T, ToggleRow } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { currentPosition, lastKnownPosition } from '../../lib/location';
import { MANEUVER_ICON } from '../../lib/maneuverIcon';
import { session } from '../../lib/session';
import { trackLines } from '../../lib/trackLines';
import { useLiveOrHome } from '../../lib/useLiveOrHome';
import { inMode, OUTDOOR_SPORTS, SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { clearGroupLines, useGroupMapLayers } from '../../state/useGroupMap';
import { setSaveFriendLines } from '../../lib/groupTracks';
import { useGroupRide } from '../../state/useGroupRide';
import { useSession } from '../../state/useSession';
import { useModalAnim } from '../../components/motion';

export default function NavigateScreen() {
  const s = useSession();
  return s.activityId ? <Recording /> : <Idle />;
}


/**
 * The grab bar at the top of a bottom panel. Tap it to fold the panel away and see the map,
 * or to bring it back; the panel itself can also be dragged.
 */
function Grabber({ collapsed, onToggle, label }: { collapsed: boolean; onToggle: (collapsed: boolean) => void; label: string }) {
  const { colors: c } = useApp();
  return (
    <Pressable
      onPress={() => onToggle(!collapsed)}
      accessibilityRole="button"
      accessibilityLabel={collapsed ? `Show ${label}` : `Hide ${label}`}
      accessibilityHint="Drag up or down to open or fold the panel"
      accessibilityState={{ expanded: !collapsed }}
      hitSlop={6}
      style={st.dragArea}
    >
      <View style={[st.grabber, { backgroundColor: c.outlineVariant }]} />
    </Pressable>
  );
}

/** The map button that opens the group ride. Shown when group rides are on in Settings. */
function GroupButton() {
  const { settings, colors: c } = useApp();
  const g = useGroupRide();
  if (!settings.groupRides) return null;
  const inGroup = !!g.active;
  // The icon stays white on the green button; in a group a small badge shows how many are in it.
  return (
    <View>
      <IconButton icon="groups" label={inGroup ? `Group ride, ${g.members.length} members` : 'Group ride'} filled onPress={() => router.navigate('/rides')} />
      {inGroup ? (
        <View pointerEvents="none" style={[st.groupBadge, { backgroundColor: c.tertiary, borderColor: c.surfaceContainerLowest }]}>
          <T v="labelSm" style={{ color: c.onTertiary }}>
            {String(g.members.length)}
          </T>
        </View>
      ) : null}
    </View>
  );
}

const isVerticalDrag = (g: { dx: number; dy: number }) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2;

/**
 * Makes a bottom panel follow the finger. Drag anywhere on it up or down and it moves with you,
 * then settles open or folded when you let go, by how far and how fast you flicked.
 * `y` runs from 0 (open) to `span` pixels (folded); `span` is null until the panel has been measured.
 */
function useDragSheet(collapsed: boolean, onChange: (collapsed: boolean) => void, span: number | null) {
  const y = useRef(new Animated.Value(0)).current;
  const ready = span != null;
  const offset = span ?? 0;
  const latest = useRef({ collapsed, onChange, offset });
  latest.current = { collapsed, onChange, offset };
  const start = useRef(0);

  const settle = useCallback(
    (to: boolean, velocity = 0) => {
      const { collapsed: was, onChange: change, offset: o } = latest.current;
      if (to !== was) change(to);
      Animated.spring(y, { toValue: to ? o : 0, velocity, useNativeDriver: false, overshootClamping: true, speed: 16, bounciness: 0 }).start();
    },
    [y],
  );

  // Put the panel where it belongs once its size is known, and again if its size changes.
  useEffect(() => {
    if (ready) y.setValue(latest.current.collapsed ? offset : 0);
  }, [ready, offset, y]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Only clearly up-or-down drags move the panel, so taps and the sideways chip row keep working.
        onMoveShouldSetPanResponderCapture: (_, g) => isVerticalDrag(g),
        onMoveShouldSetPanResponder: (_, g) => isVerticalDrag(g),
        onPanResponderGrant: () => {
          y.stopAnimation((v) => {
            start.current = v;
          });
        },
        onPanResponderMove: (_, g) => {
          const o = latest.current.offset;
          y.setValue(Math.min(o, Math.max(0, start.current + g.dy)));
        },
        onPanResponderRelease: (_, g) => {
          const o = latest.current.offset;
          const at = Math.min(o, Math.max(0, start.current + g.dy));
          const to = g.vy > 0.5 ? true : g.vy < -0.5 ? false : at > o / 2;
          settle(to, g.vy);
        },
        onPanResponderTerminate: () => settle(latest.current.collapsed),
        onPanResponderTerminationRequest: () => false,
      }),
    [y, settle],
  );

  const range = offset || 1;
  const fullOpacity = y.interpolate({ inputRange: [0, range * 0.6], outputRange: [1, 0], extrapolate: 'clamp' });
  const peekOpacity = y.interpolate({ inputRange: [range * 0.4, range], outputRange: [0, 1], extrapolate: 'clamp' });

  return { y, pan, ready, settle, fullOpacity, peekOpacity };
}

const TRACK_SPORTS: Sport[] = ['car', 'two-wheeler', ...OUTDOOR_SPORTS, 'transit'];

/** The extra options of the Navigate panel, in a sheet that opens from the three-dot button. */
function MoreSheet({ open, onClose, friendLines = false }: { open: boolean; onClose: () => void; friendLines?: boolean }) {
  const { colors: c, settings, setSetting } = useApp();
  const insets = useSafeAreaInsets();
  const go = (href: string) => {
    onClose();
    router.push(href as never);
  };
  const palette = useChartColors();
  const links: Array<{ key: string; label: string; hint: string; icon: IconName; href: string }> = [
    // Build 95: friends' lines can be cleared here too, after your own recording has ended.
    ...(friendLines ? [{ key: 'clear-group', label: "Clear friends' lines", hint: 'Hide their lines up to now. Their dots stay', icon: 'layers-clear' as IconName, href: '' }] : []),
    { key: 'history', label: 'Route history', hint: 'Show and follow your recorded routes', icon: 'layers', href: '/history' },
    { key: 'timeline', label: 'Timeline', hint: 'Your activities by day', icon: 'timeline', href: '/timeline' },
    { key: 'layers', label: 'Map layers', hint: 'Change how the map looks', icon: 'map', href: '/layers' },
    { key: 'settings', label: 'Recording settings', hint: 'GPS, auto pause and more', icon: 'tune', href: '/settings/recording' },
  ];
  const anim = useModalAnim(open);
  return (
    <Modal visible={anim.mounted} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[{ flex: 1 }, anim.backdrop]}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Close more options" />
      </Animated.View>
      <Animated.View style={[st.moreSheet, anim.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
        <View style={[st.grabber, { backgroundColor: c.outlineVariant, alignSelf: 'center' }]} />
        <View style={[st.moreCard, { backgroundColor: c.surfaceContainer }]}>
          <LineColorPicker value={settings.recordLineColor} onChange={(col) => void setSetting('recordLineColor', col)} />
        </View>
        <View style={[st.moreCard, { backgroundColor: c.surfaceContainer, paddingVertical: 0, paddingHorizontal: 0, overflow: 'hidden' }]}>
          <ToggleRow
            icon="pause-circle-outline"
            title="Auto-pause when you stop"
            subtitle={settings.autoPause ? 'On: pauses when you stop, carries on when you move' : 'Off: you pause and resume yourself'}
            value={settings.autoPause}
            onChange={(v) => void setSetting('autoPause', v)}
          />
        </View>
        <View style={[st.moreCard, { backgroundColor: c.surfaceContainer, paddingVertical: spacing.xs }]}>
          {links.map((l, i) => {
            const tint = palette[i % palette.length]!;
            return (
              <Pressable
                key={l.key}
                onPress={() => (l.key === 'clear-group' ? (clearGroupLines(), onClose()) : go(l.href))}
                accessibilityRole="button"
                accessibilityLabel={l.label}
                style={({ pressed }) => [st.linkRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.outlineVariant }, pressed && { opacity: 0.6 }]}
              >
                <View style={[st.linkBubble, { backgroundColor: `${tint}26` }]}>
                  <Icon name={l.icon} size={20} color={tint} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="labelLg">{l.label}</T>
                  <T v="bodySm" tone="muted" numberOfLines={1}>
                    {l.hint}
                  </T>
                </View>
                <Icon name="chevron-right" size={22} color={c.onSurfaceVariant} />
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
    </Modal>
  );
}

function Idle() {
  const { colors: c, settings, setSetting } = useApp();
  const insets = useSafeAreaInsets();
  const initial = settings.recordSport ?? settings.defaultSport;
  const [sport, setSport] = useState<Sport>(initial);
  // The app mode decides which types can be recorded; a type from the other side moves to this side's first.
  useEffect(() => {
    if (!inMode(sport, settings.trackMode)) {
      const next = TRACK_SPORTS.find((k) => inMode(k, settings.trackMode));
      if (next) {
        setSport(next);
        void setSetting('recordSport', next);
      }
    }
  }, [settings.trackMode, sport, setSetting]);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [sportOpen, setSportOpen] = useState(false);
  const map = useRef<TrailMapHandle>(null);
  const [collapsed, setCollapsed] = useState(settings.navPanelCollapsed);
  const [sheetHeight, setSheetHeight] = useState(0);
  // Where the panel's content starts, and how tall the folded summary row is: together they set how much stays on screen when folded.
  const [bodyTop, setBodyTop] = useState(0);
  const [miniHeight, setMiniHeight] = useState(0);
  const peek = bodyTop + miniHeight + spacing.page;
  const sheet = useDragSheet(
    collapsed,
    (v) => {
      setCollapsed(v);
      void setSetting('navPanelCollapsed', v);
    },
    sheetHeight && bodyTop && miniHeight ? Math.max(0, sheetHeight - peek) : null,
  );
  const [startCenter] = useState(settings.lastMapCenter ?? settings.homeAddress ?? undefined);
  // Other riders in a group ride, if any. Empty when not in a group.
  const group = useGroupMapLayers(null);

  const remember = useCallback(
    (p: { lat: number; lon: number }) => void setSetting('lastMapCenter', { lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 }),
    [setSetting],
  );
  // Opens on the live position when location is on, and on the saved home address when it is off.
  const { mode, home } = useLiveOrHome(map, { zoom: 16, onLive: remember });

  // Centres on the phone at once with its last known position, then on a fresh fix, and remembers it.
  const locate = useCallback(async () => {
    try {
      const quick = await lastKnownPosition();
      if (quick) void map.current?.centerOn(quick, 16);
      const p = await currentPosition();
      if (p) {
        void map.current?.centerOn(p, 16);
        remember(p);
      }
    } catch {
      // No permission: the map stays where it is.
    }
  }, [remember]);

  const pick = (s: Sport) => {
    setSport(s);
    void setSetting('recordSport', s);
  };

  const startLabel = sport === 'car' ? 'Start car tracking' : sport === 'two-wheeler' ? 'Start two-wheeler tracking' : sport === 'transit' ? 'Start train or bus tracking' : `Start ${SPORT_INFO[sport].label.toLowerCase()}`;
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
    <View style={{ flex: 1, backgroundColor: c.surface, overflow: 'hidden' }}>
      <TrailMap
        ref={map}
        follow="default"
        compassTop={insets.top + 12}
        layers
        initialCenter={startCenter}
        initialZoom={startCenter ? 14 : 12}
        lines={group.lines}
        pins={[...(mode === 'home' && home ? [{ id: 'home', at: home, color: c.primary, label: `Home: ${home.label}`, children: <HomePin color={c.primary} /> }] : []), ...group.pins]}
      />
      <View style={[st.recenter, { top: insets.top + 12, bottom: undefined, gap: spacing.sm }]}>
        <IconButton icon="layers" label="Map layers" filled onPress={() => router.push('/layers')} />
        <GroupButton />
      </View>
      {sheetHeight && sheet.ready ? (
        <Animated.View style={[st.recenter, { bottom: sheetHeight + spacing.md, transform: [{ translateY: sheet.y }] }]}>
          <IconButton icon="my-location" label="Show where I am" filled onPress={() => void locate()} />
        </Animated.View>
      ) : null}
      <Animated.View
        {...sheet.pan.panHandlers}
        style={[
          st.sheet,
          { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingTop: 0, opacity: sheet.ready ? 1 : 0, transform: [{ translateY: sheet.y }] },
        ]}
        onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
      >
        <Grabber collapsed={collapsed} onToggle={(v) => sheet.settle(v)} label="tracking options" />
        <View onLayout={(e) => setBodyTop(e.nativeEvent.layout.y)}>
          <Animated.View style={{ gap: spacing.md, opacity: sheet.fullOpacity }} pointerEvents={collapsed ? 'none' : 'auto'}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <T v="titleLg" style={{ flex: 1 }}>
                What are you tracking?
              </T>
              {settings.trackMode !== 'all' ? (
                <InfoTip title={`${settings.trackMode === 'travel' ? 'Travel' : 'Fitness'} mode`}>
                  {settings.trackMode === 'travel'
                    ? 'Only car, two-wheeler and train or bus trips can be recorded. You can change the app mode in Settings.'
                    : 'Only walks, runs, hikes and rides can be recorded. You can change the app mode in Settings.'}
                </InfoTip>
              ) : null}
              <IconButton icon="more-vert" label="More options" onPress={() => setMore(true)} />
            </View>
            {/* One button for the type; the full list opens in a pop-up. */}
            <Pressable
              onPress={() => setSportOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Activity type: ${SPORT_INFO[sport].label}. Tap to change`}
              style={({ pressed }) => [st.sportButton, { backgroundColor: c.surfaceContainer, opacity: pressed ? 0.8 : 1 }]}
            >
              <View style={[st.miniIcon, { backgroundColor: c.primaryContainer }]}>
                <Icon name={SPORT_INFO[sport].icon} size={22} color={c.onPrimaryContainer} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="titleMd">{SPORT_INFO[sport].label}</T>
                <T v="bodySm" tone="muted">
                  Tap to change
                </T>
              </View>
              <Icon name="expand-more" size={24} color={c.onSurfaceVariant} />
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Pressable onPress={() => setMore(true)} accessibilityRole="button" accessibilityLabel="Change the line colour" hitSlop={8} style={[st.colorDot, { backgroundColor: settings.recordLineColor, borderColor: c.outlineVariant }]} />
              <Button label={startLabel} icon="fiber-manual-record" onPress={start} loading={busy} style={{ flex: 1 }} />
            </View>
          </Animated.View>
          {/* The folded summary sits over the top of the full panel and fades in as the panel goes down. */}
          <Animated.View
            style={[st.mini, { opacity: sheet.peekOpacity }]}
            pointerEvents={collapsed ? 'box-none' : 'none'}
            importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
            accessibilityElementsHidden={!collapsed}
            onLayout={(e) => setMiniHeight(e.nativeEvent.layout.height)}
          >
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
                  Drag up to change
                </T>
              </View>
            </View>
            <Button label="Start" icon="fiber-manual-record" onPress={start} loading={busy} compact />
          </Animated.View>
        </View>
      </Animated.View>
      <MoreSheet open={more} onClose={() => setMore(false)} friendLines={group.lines.length > 0} />
      <MenuSheet
        open={sportOpen}
        onClose={() => setSportOpen(false)}
        title="What are you tracking?"
        actions={TRACK_SPORTS.filter((k) => inMode(k, settings.trackMode)).map((k) => ({
          key: k,
          label: SPORT_INFO[k].label,
          icon: k === sport ? 'check-circle' : SPORT_INFO[k].icon,
          onPress: () => pick(k),
        }))}
      />
    </View>
  );
}

function Recording() {
  const s = useSession();
  const { colors: c, settings, setSetting, repos } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // The panel folds by shrinking its middle part (the big timer and stats) down to the one-line summary.
  // The parts above and below it, and both heights of the middle, are measured so the map buttons ride on the panel's top edge.
  const [topHeight, setTopHeight] = useState(0);
  const [bottomHeight, setBottomHeight] = useState(0);
  const [fullHeight, setFullHeight] = useState(0);
  const [miniHeight, setMiniHeight] = useState(0);
  const span = fullHeight && miniHeight ? Math.max(0, fullHeight - miniHeight) : null;
  const sheet = useDragSheet(collapsed, setCollapsed, span);
  const bodyHeight = useMemo(
    () => sheet.y.interpolate({ inputRange: [0, span || 1], outputRange: [fullHeight, span ? miniHeight : fullHeight], extrapolate: 'clamp' }),
    [sheet.y, span, fullHeight, miniHeight],
  );
  const lift = useMemo(() => Animated.multiply(bodyHeight, -1), [bodyHeight]);
  const sheetBase = topHeight + bottomHeight + spacing.page + 2 * spacing.md;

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

  // Other riders in a group ride, if any. Empty when not in a group.
  // Build 103: a friend's line is their whole current recording (each rider's line starts afresh
  // when they start recording), so a route from while you were offline shows too.
  const group = useGroupMapLayers(s.lastFix);
  const lines = useMemo(() => {
    const out: MapLine[] = [...group.lines];
    if (s.route) out.push({ id: 'route', points: s.route.coordinates, color: c.primary, width: 6, arrows: true });
    if (rec) out.push(...trackLines(rec.segments, s.lineColor ?? c.secondary, { id: 'track-', arrows: true }));
    return out;
  }, [s.route, rec?.segments, c, s.lineColor, group.lines]);

  const pins = [
    ...(s.route ? [{ id: 'dest', at: s.route.destination, color: c.secondary, size: 18 }] : []),
    ...s.notes.map((p) => ({ id: `note-${p.note.id}`, at: p.note, color: c.primary, label: `${NOTE_KIND_LABEL[p.note.kind]}${p.note.text ? `: ${p.note.text}` : ''}`, children: <NoteBadge kind={p.note.kind} size={24} /> })),
    ...s.stops.map((p, i) => ({ id: `stop-${p.id}`, at: p, color: c.tertiary, children: <Letter letter={String(i + 1)} color={c.tertiary} />, onPress: () => router.push(`/stop/${p.id}`) })),
    ...group.pins,
  ];
  const stats = rec?.stats;
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);
  // Changing the activity type while recording (added in 0.2.31).
  const [typeSheet, setTypeSheet] = useState(false);
  const [changingType, setChangingType] = useState(false);
  const changeType = async (to: Sport) => {
    setChangingType(true);
    try {
      await session.changeSport(to);
    } catch (e) {
      Alert.alert('Type not changed', (e as Error).message);
    } finally {
      setChangingType(false);
    }
  };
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
  // Build 93: battery saver often stops GPS with the screen off, which draws dashed straight lines. Say so during a recording.
  const [batterySaver, setBatterySaver] = useState(false);
  const recording = !!rec;
  useEffect(() => {
    if (Platform.OS !== 'android' || !recording) return;
    let alive = true;
    Battery.isBatteryOptimizationEnabledAsync()
      .then((on) => alive && setBatterySaver(on))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [recording]);
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);
  const saveNote = async (d: NoteDraft) => {
    const routeId = s.route?.id;
    if (!routeId) return;
    await repos.routes.addNote({ routeId, lat: d.at.lat, lon: d.at.lon, kind: d.kind, text: d.text });
    await session.reloadNotes();
  };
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

  // Build 103: in a group ride with friends' lines, Finish asks whether to keep only yours or theirs too.
  const finish = () =>
    Alert.alert(
      'Finish this activity?',
      group.lines.length ? 'Save only your route, or yours with your friends\' routes? Their routes show in Timeline under Group rides.' : 'It will be saved on this phone.',
      group.lines.length
        ? [
            { text: 'Keep going', style: 'cancel' },
            { text: 'Only mine', onPress: () => void finishNow(false) },
            { text: 'Mine + friends', onPress: () => void finishNow(true) },
          ]
        : [
            { text: 'Keep going', style: 'cancel' },
            { text: 'Finish', onPress: () => void finishNow(true) },
          ],
    );
  const finishNow = async (withFriends: boolean) => {
          setSaveFriendLines(withFriends);
          setBusy(true);
          try {
            const id = await session.finish();
            if (id) {
              router.replace(`/activity/${id}`);
              // Share cards (0.2.30): opens on top of the saved activity; can be turned off on that page.
              if (settings.shareAfterRecording) setTimeout(() => router.push(`/share-activity?id=${id}`), 350);
            } else Alert.alert('Nothing to save', 'Fewer than two GPS points were recorded, so no activity was saved.');
          } catch (e) {
            Alert.alert('Could not finish', (e as Error).message);
          } finally {
            setBusy(false);
          }
  };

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
            {paused ? (s.autoPaused ? 'Auto-paused, starts again when you move' : 'Paused') : `Recording ${rec ? SPORT_INFO[rec.sport].label.toLowerCase() : ''}`}
          </T>
          {!s.lastFix ? <T tone="muted">Waiting for GPS…</T> : null}
        </View>
      )}

      <Animated.View style={[st.recenter, { bottom: sheetBase + spacing.md + 60, gap: spacing.sm, transform: [{ translateY: lift }] }]}>
        <GroupButton />
        <IconButton icon="layers" label="Map layers" filled onPress={() => router.push('/layers')} />
      </Animated.View>
      {!following ? (
        <Animated.View style={[st.recenter, { bottom: sheetBase + spacing.md, transform: [{ translateY: lift }] }]}>
          <IconButton icon="my-location" label="Follow my position" filled onPress={() => {
            if (s.lastFix && map.current) map.current.centerOn(s.lastFix, 17).then(() => setFollowing(true));
            else setFollowing(true);
          }} />
        </Animated.View>
      ) : null}

      <Animated.View {...sheet.pan.panHandlers} style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingTop: 0 }]}>
        <View style={{ gap: spacing.md }} onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
        <Grabber collapsed={collapsed} onToggle={(v) => sheet.settle(v)} label="recording details" />
        {s.noteAhead && !nav?.arrived ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.xs }} accessibilityLiveRegion="polite">
            <NoteBadge kind={s.noteAhead.note.kind} size={30} />
            <View style={{ flex: 1 }}>
              <T v="titleMd">{`${NOTE_KIND_LABEL[s.noteAhead.note.kind]} ${s.noteAhead.ahead < 15 ? 'here' : `in ${f.distance(s.noteAhead.ahead)}`}`}</T>
              {s.noteAhead.note.text ? (
                <T v="bodySm" tone="muted" numberOfLines={1}>
                  {s.noteAhead.note.text}
                </T>
              ) : null}
            </View>
          </View>
        ) : null}
        </View>
        <Animated.View style={{ height: sheet.ready ? bodyHeight : undefined, overflow: 'hidden' }}>
          <Animated.View
            style={{ gap: spacing.md, opacity: sheet.ready ? sheet.fullOpacity : 1 }}
            pointerEvents={collapsed ? 'none' : 'auto'}
            importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
            accessibilityElementsHidden={collapsed}
            onLayout={(e) => setFullHeight(e.nativeEvent.layout.height)}
          >
        <T v="displayLg" style={{ textAlign: 'center' }}>
          {formatClock(rec?.elapsed ?? 0)}
        </T>
        {(() => {
          const kcal = rec && stats ? caloriesBurned({ sport: rec.sport, distance: stats.distance, movingTime: stats.movingTime, gain: stats.elevationGain }, settings.weightKg) : null;
          const parts = [s.steps != null ? `${s.steps.toLocaleString()} steps` : '', kcal ? `${kcal.defaultWeight ? 'about ' : ''}${kcal.kcal.toLocaleString()} kcal` : ''].filter(Boolean);
          return parts.length ? (
            <T v="titleMd" tone="muted" style={{ textAlign: 'center', marginTop: -spacing.sm }}>
              {parts.join('  •  ')}
            </T>
          ) : null;
        })()}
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
        {s.sportHint && rec ? (
          <SportHint
            hint={s.sportHint}
            sport={rec.sport}
            imperial={settings.units === 'imperial'}
            busy={changingType}
            onChange={(to) => void changeType(to)}
            onOther={() => setTypeSheet(true)}
            onKeep={() => session.dismissSportHint()}
          />
        ) : null}
        {s.rerouteError && !nav?.offRoute ? <Notice tone="warning">{s.rerouteError}</Notice> : null}
        {group.lines.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center' }}>
            {[{ uid: 'me', name: 'You (with arrows)', color: s.lineColor ?? c.secondary }, ...group.riders.filter((r) => group.lines.some((l) => l.id === `group-${r.uid}` || l.id.startsWith(`group-${r.uid}-`)))].map((r) => (
              <View key={r.uid} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <View style={{ width: 16, height: 4, borderRadius: 2, backgroundColor: r.color }} />
                <T v="labelMd" tone="muted">
                  {r.name}
                </T>
              </View>
            ))}
          </View>
        ) : null}
        {batterySaver ? (
          <View style={{ gap: spacing.xs }}>
            <Notice icon="battery-alert" tone="warning">Battery saver can stop GPS when the screen is off. Those parts show as dashed straight lines. Set this app to no battery limits.</Notice>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label="Open settings" icon="settings" kind="tonal" compact style={{ flex: 1 }} onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).catch(() => {}).then(() => Battery.isBatteryOptimizationEnabledAsync().then(setBatterySaver).catch(() => {}))} />
              <Button label="Not now" kind="outline" compact style={{ flex: 1 }} onPress={() => setBatterySaver(false)} />
            </View>
          </View>
        ) : null}
        <GroupAlertNotice />
        {liveOff && !settings.liveUpdateTipClosed ? (
          <View style={{ gap: spacing.xs }}>
            <Notice icon="timer">Live updates are off for this app, so the timer can't show next to the clock.</Notice>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label="Turn on" icon="settings" kind="tonal" compact style={{ flex: 1 }} onPress={() => RecordingNotification?.openLiveUpdateSettings()} />
              <Button label="Not now" kind="ghost" compact style={{ flex: 1 }} onPress={() => setSetting('liveUpdateTipClosed', true)} />
            </View>
          </View>
        ) : null}
          </Animated.View>
          {/* The folded summary sits over the top of the full details and fades in as the panel folds. */}
          <Animated.View
            style={[st.mini, { alignItems: 'baseline', justifyContent: 'center', gap: spacing.md, opacity: sheet.ready ? sheet.peekOpacity : 0 }]}
            pointerEvents="none"
            importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
            accessibilityElementsHidden={!collapsed}
            onLayout={(e) => setMiniHeight(e.nativeEvent.layout.height)}
          >
            <T v="headlineSm">{formatClock(rec?.elapsed ?? 0)}</T>
            <T v="titleMd" tone="muted">
              {nav && s.route ? (nav.arrived ? 'Arrived' : `${f.distance(nav.remainingDistance)} left`) : f.distance(stats?.distance ?? 0)}
            </T>
          </Animated.View>
        </Animated.View>
        <View style={{ gap: spacing.md }} onLayout={(e) => setBottomHeight(e.nativeEvent.layout.height)}>
        {s.stops.length ? (
          <View style={st.controls}>
            <Chip label={`${s.stops.length} ${s.stops.length === 1 ? 'stop' : 'stops'}`} icon="place" onPress={() => router.push(`/stop/${s.stops[s.stops.length - 1]!.id}`)} />
          </View>
        ) : null}
        <NoteEditor draft={noteDraft} onClose={() => setNoteDraft(null)} onSave={saveNote} hint={s.route ? `Saved at your position on ${s.route.name}, for next time too.` : undefined} />
        <View style={st.controls}>
          <IconButton icon="more-horiz" label="More: add a stop, voice, discard" size={48} onPress={() => setMenu(true)} />
          <Button
            label={paused ? 'Resume' : 'Pause'}
            icon={paused ? 'play-arrow' : 'pause'}
            kind="tonal"
            style={{ flex: 1 }}
            onPress={() => (paused ? session.resume() : session.pause()).catch((e: Error) => Alert.alert('Could not resume', e.message))}
          />
          <Button label="Finish" icon="stop" kind="danger" style={{ flex: 1 }} onPress={finish} loading={busy} />
        </View>
        {rec ? (
          <SportSheet
            open={typeSheet}
            onClose={() => setTypeSheet(false)}
            current={rec.sport}
            suggest={s.sportHint?.suggest}
            onPick={(to) => void changeType(to)}
            note="Everything recorded so far stays."
          />
        ) : null}
        <MenuSheet
          open={menu}
          onClose={() => setMenu(false)}
          title="While recording"
          actions={[
            rec
              ? { key: 'type', label: 'Change activity type', hint: `Now ${SPORT_INFO[rec.sport].label.toLowerCase()}. Picked the wrong one? Nothing recorded is lost.`, icon: SPORT_INFO[rec.sport].icon, onPress: () => setTypeSheet(true) }
              : null,
            { key: 'stop', label: 'Add a stop here', hint: 'Mark where you are, with photos and a note', icon: 'add-location-alt', loading: adding, onPress: () => void addStop() },
            group.lines.length
              ? { key: 'clear-group', label: "Clear friends' lines", hint: 'Their lines start again from now. Their dots stay, and their full routes are still saved when you finish.', icon: 'layers-clear', onPress: () => (clearGroupLines(), setMenu(false)) }
              : null,
            s.route?.id
              ? {
                  key: 'note',
                  label: 'Add a trail note',
                  hint: `Saved on ${s.route.name} for next time`,
                  icon: 'add-comment',
                  onPress: () => {
                    if (!s.lastFix) {
                      Alert.alert('Waiting for GPS', 'A note can be added once your position is known.');
                      return;
                    }
                    setNoteDraft({ at: { lat: s.lastFix.lat, lon: s.lastFix.lon }, kind: 'water', text: '' });
                  },
                }
              : null,
            settings.groupRides
              ? { key: 'group', label: 'Group ride', hint: 'Start or join a group and see your friends', icon: 'groups', onPress: () => router.navigate('/rides') }
              : null,
            { key: 'voice', label: s.voice ? 'Mute voice' : 'Turn voice on', icon: s.voice ? 'volume-off' : 'volume-up', onPress: () => session.setVoice(!s.voice) },
            { key: 'discard', label: 'Discard this activity', icon: 'delete-outline', danger: true, onPress: discard },
          ]}
        />
        </View>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  groupBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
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
  grabber: { width: 40, height: 4, borderRadius: 2 },
  dragArea: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.sm, marginBottom: -spacing.sm },
  mini: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  moreSheet: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, paddingTop: spacing.sm, gap: spacing.md },
  sportButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, paddingRight: spacing.md, borderRadius: radii.lg },
  moreCard: { borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2 },
  linkBubble: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  colorDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 2 },
  miniIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
