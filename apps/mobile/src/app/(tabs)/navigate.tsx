import { formatClock, maneuverAction, type Sport } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Icon, IconButton, Notice, StatRow, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { currentPosition } from '../../lib/location';
import { MANEUVER_ICON } from '../../lib/maneuverIcon';
import { session } from '../../lib/session';
import { SPORT_INFO, SPORT_ORDER } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';

export default function NavigateScreen() {
  const s = useSession();
  return s.activityId ? <Recording /> : <Idle />;
}

function Idle() {
  const { colors: c, settings } = useApp();
  const insets = useSafeAreaInsets();
  const [sport, setSport] = useState<Sport>(settings.defaultSport);
  const [busy, setBusy] = useState(false);
  const map = useRef<TrailMapHandle>(null);

  useEffect(() => {
    currentPosition()
      .then((p) => p && map.current?.centerOn(p, 16))
      .catch(() => {});
  }, []);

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
        <IconButton icon="layers" label="Map layers" filled onPress={() => router.push('/layers')} />
      </View>
      <View style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
        <T v="headlineSm">Record or navigate</T>
        <T tone="muted">Record a free activity with GPS, or open a saved route and start navigation from there.</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {SPORT_ORDER.map((k) => (
            <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={k === sport} onPress={() => setSport(k)} />
          ))}
        </ScrollView>
        <Button label="Start recording" icon="fiber-manual-record" onPress={start} loading={busy} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Saved routes" kind="outline" icon="bookmarks" style={{ flex: 1 }} onPress={() => router.push('/saved')} />
          <Button label="Plan a route" kind="outline" icon="route" style={{ flex: 1 }} onPress={() => router.push('/plan')} />
        </View>
      </View>
    </View>
  );
}

function Recording() {
  const s = useSession();
  const { colors: c, settings } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Zoom in on where you are as soon as recording starts, then keep the map on you.
  useEffect(() => {
    let live = true;
    const zoomIn = (p: { lat: number; lon: number } | null) => {
      if (!live) return;
      if (p) map.current?.centerOn(p, 17);
      setTimeout(() => live && setFollowing(true), p ? 900 : 0);
    };
    const known = session.snapshot.lastFix;
    if (known) zoomIn(known);
    else currentPosition().then(zoomIn, () => zoomIn(null));
    return () => {
      live = false;
    };
  }, []);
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
    const out = [];
    if (s.route) out.push({ id: 'route', points: s.route.coordinates, color: c.primary, width: 6 });
    rec?.segments.forEach((seg, i) => {
      if (seg.length > 1) out.push({ id: `track-${i}`, points: seg, color: c.secondary, width: 4 });
    });
    return out;
  }, [s.route, rec?.segments, c]);

  const pins = s.route ? [{ id: 'dest', at: s.route.destination, color: c.secondary, size: 18 }] : [];
  const stats = rec?.stats;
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

      <View style={[st.recenter, { bottom: 360 }]}>
        <IconButton icon="layers" label="Map layers" filled onPress={() => router.push('/layers')} />
      </View>
      {!following ? (
        <View style={[st.recenter, { bottom: 300 }]}>
          <IconButton icon="my-location" label="Follow my position" filled onPress={() => {
            if (s.lastFix) map.current?.centerOn(s.lastFix, 17);
            setTimeout(() => setFollowing(true), s.lastFix ? 700 : 0);
          }} />
        </View>
      ) : null}

      <View style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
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
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
