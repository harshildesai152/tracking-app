import type { Activity, ActivityPhoto, Collection, RouteSummary, Totals } from '@tracking/db';
import { mapFocus, type LatLng } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionMenu } from '../../components/ActionMenu';
import { InfoTip } from '../../components/InfoTip';
import { Timeline } from '../../components/Timeline';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Icon, IconButton, ListRow, T, type IconName, HeroCard, splitFigure } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { RevealScrollView } from '../../components/motion';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { inMode, MODE_INFO, SPORT_INFO } from '../../lib/sports';
import { useApp, useColors } from '../../state/app';

type Tab = 'overview' | 'timeline' | 'photos';

function CountCard({ value, label, icon, onPress }: { value: number; label: string; icon: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${value} ${label}`} style={[st.count, { backgroundColor: c.surfaceContainerLowest }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="headlineLg">{String(value)}</T>
        <Icon name={icon} size={22} color={c.onSurfaceVariant} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T v="bodyMd">{label}</T>
        <Icon name="chevron-right" size={18} color={c.onSurfaceVariant} />
      </View>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="bodySm" tone="muted">
        {label}
      </T>
      <T v="titleLg">{value}</T>
    </View>
  );
}

function Header({ title, onPress, right }: { title: string; onPress?: () => void; right?: ReactNode }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} accessibilityRole={onPress ? 'button' : undefined}>
      <T v="headlineSm">{title}</T>
      {right ?? (onPress ? <Icon name="chevron-right" size={24} color={c.onSurface} /> : null)}
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { repos, settings, setSetting, dark, dataVersion, colors: c } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('overview');
  const [allTotals, setTotals] = useState<Totals | null>(null);
  const [counts, setCounts] = useState({ places: 0, done: 0 });
  const [allRoutes, setRoutes] = useState<RouteSummary[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [allActivities, setActivities] = useState<Activity[]>([]);
  const [photos, setPhotos] = useState<ActivityPhoto[]>([]);
  const [tracks, setTracks] = useState<Array<{ id: string; points: LatLng[] }>>([]);
  const statsMap = useRef<TrailMapHandle>(null);

  useEffect(() => {
    repos.stats.totals().then(setTotals);
    Promise.all([repos.routes.list({ limit: 10_000 }), repos.places.list(), repos.stats.completedRoutes()]).then(([r, p, d]) => {
      setRoutes(r);
      setCounts({ places: p.length, done: d });
    });
    repos.collections.list().then(setCollections);
    repos.activities.list({ limit: 10_000 }).then((a) => setActivities(a.filter((x) => x.status === 'finished')));
    repos.activities.allPhotos().then(setPhotos);
    repos.activities.allTracks(6).then(setTracks);
  }, [repos, dataVersion]);

  // The Fitness or Travel switch: Both keeps the all-time totals; one side adds up its own activities.
  const mode = settings.trackMode;
  const activities = useMemo(() => allActivities.filter((a) => inMode(a.sport, mode)), [allActivities, mode]);
  const totals = useMemo<Totals | null>(
    () =>
      mode === 'all'
        ? allTotals
        : activities.reduce<Totals>(
            (t, a) => ({ activities: t.activities + 1, distance: t.distance + a.distance, movingTime: t.movingTime + a.movingTime, elapsed: t.elapsed + a.elapsed, gain: t.gain + a.gain }),
            { activities: 0, distance: 0, movingTime: 0, elapsed: 0, gain: 0 },
          ),
    [mode, allTotals, activities],
  );
  // Photos, the map, saved routes and completed routes follow the app mode too.
  const modeIds = useMemo(() => new Set(activities.map((a) => a.id)), [activities]);
  const month = useMemo(() => {
    const d = new Date();
    const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const inMonth = activities.filter((a) => a.startedAt >= from);
    return { count: inMonth.length, big: splitFigure(f.distance(inMonth.reduce((t, a) => t + (a.distance || 0), 0))) };
  }, [activities, f]);
  const shownPhotos = useMemo(() => (mode === 'all' ? photos : photos.filter((p) => modeIds.has(p.activityId))), [mode, photos, modeIds]);
  const shownTracks = useMemo(() => (mode === 'all' ? tracks : tracks.filter((t) => modeIds.has(t.id.slice(0, t.id.lastIndexOf(':'))))), [mode, tracks, modeIds]);
  const routesInMode = useMemo(() => allRoutes.filter((r) => inMode(r.sport, mode)), [allRoutes, mode]);
  const routesDone = mode === 'all' ? counts.done : routesInMode.filter((r) => r.completedAt != null).length;
  // Short tracks far apart would draw as dots, so the small map fits to the latest area then.
  const focus = useMemo(() => {
    const started = new Map(allActivities.map((a) => [a.id, a.startedAt]));
    return mapFocus(shownTracks.map((t) => ({ points: t.points, startedAt: started.get(t.id.slice(0, t.id.lastIndexOf(':'))) ?? 0 })));
  }, [shownTracks, allActivities]);
  const allPoints = focus.points;
  useEffect(() => {
    if (allPoints.length && tab === 'overview') setTimeout(() => statsMap.current?.fitTo(allPoints, 32), 400);
  }, [allPoints, tab]);
  // Fit again when the tab comes back into view, as a map that was hidden can miss the first fit.
  useFocusEffect(
    useCallback(() => {
      if (allPoints.length && tab === 'overview') {
        const t = setTimeout(() => statsMap.current?.fitTo(allPoints, 32), 300);
        return () => clearTimeout(t);
      }
      return undefined;
    }, [allPoints, tab]),
  );

  const name = settings.profileName || 'Your profile';
  const sport = SPORT_INFO[settings.defaultSport];

  const changePhoto = () => {
    const use = async (source: 'camera' | 'library') => {
      try {
        const path = await pickPhoto(source);
        if (!path) return;
        if (settings.profilePhoto) await deletePhotoFile(settings.profilePhoto);
        await setSetting('profilePhoto', path);
      } catch (e) {
        Alert.alert('Photo not added', (e as Error).message);
      }
    };
    Alert.alert('Profile photo', 'The photo stays on this phone.', [
      { text: 'Take photo', onPress: () => use('camera') },
      { text: 'Choose from gallery', onPress: () => use('library') },
      ...(settings.profilePhoto
        ? [{ text: 'Remove photo', style: 'destructive' as const, onPress: async () => (await deletePhotoFile(settings.profilePhoto), setSetting('profilePhoto', '')) }]
        : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const shareSummary = () => {
    const t = totals;
    const lines = [
      `${name} on Tracking App`,
      `${t?.activities ?? 0} activities, ${f.distance(t?.distance ?? 0)}, ${f.elevation(t?.gain ?? 0)} climbed, ${f.duration(t?.movingTime ?? 0)} moving.`,
    ];
    void Share.share({ message: lines.join('\n') });
  };

  const photoSize = (width - spacing.page * 2 - spacing.xs * 2) / 3;

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <RevealScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.page, paddingBottom: spacing.section * 2, gap: spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Change profile photo">
            <View style={[st.avatar, { backgroundColor: c.primaryContainer }]}>
              {settings.profilePhoto ? (
                <Image source={{ uri: settings.profilePhoto }} style={StyleSheet.absoluteFill} />
              ) : (
                <T v="headlineLg" style={{ color: c.onPrimaryContainer }}>
                  {(settings.profileName.trim()[0] ?? '?').toUpperCase()}
                </T>
              )}
            </View>
            <View style={[st.edit, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
              <Icon name="edit" size={13} color={c.onSurface} />
            </View>
          </Pressable>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Change your name in Settings">
              <T v="headlineSm" numberOfLines={1}>
                {name}
              </T>
              {!settings.profileName ? (
                <T v="bodySm" tone="muted">
                  Tap to add your name
                </T>
              ) : null}
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={[st.tag, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}>
                <Icon name={sport.icon} size={14} color={c.onSurface} />
                <T v="labelMd">{sport.label}</T>
              </View>
              <InfoTip title="Your data" size={18}>
                Everything here is stored on this phone.
              </InfoTip>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.xs, alignSelf: 'flex-start' }}>
            <IconButton icon="settings" label="Settings" onPress={() => router.push('/settings')} filled />
            <ActionMenu
              filled
              title="Profile"
              label="More profile options"
              actions={[
                { key: 'share', label: 'Share my totals', icon: 'ios-share', onPress: shareSummary },
                { key: 'theme', label: dark ? 'Switch to light theme' : 'Switch to dark theme', icon: dark ? 'light-mode' : 'dark-mode', onPress: () => void setSetting('theme', dark ? 'light' : 'dark') },
                { key: 'body', label: 'Body, steps and calories', icon: 'directions-walk', onPress: () => router.push('/settings/body') },
              ]}
            />
          </View>
        </View>

        {/* Design D: this month's distance big on the top card, then the profile's other figures. */}
        <HeroCard label="This month" value={month.big.value} small={month.big.small} note={`${month.count} ${month.count === 1 ? 'activity' : 'activities'} this month • ${activities.length} in all`} />

        {/* Progress left the bottom bar; it opens from here, the same page as before. */}
        <Pressable
          onPress={() => router.push('/progress')}
          accessibilityRole="button"
          accessibilityLabel="Open progress: daily plan, streaks and analytics"
          style={({ pressed }) => [st.progressCard, { backgroundColor: c.primaryContainer, opacity: pressed ? 0.85 : 1 }]}
        >
          <View style={[st.progressIcon, { backgroundColor: c.surfaceContainerLowest }]}>
            <Icon name="insights" size={24} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="titleMd" style={{ color: c.onPrimaryContainer }}>
              Progress
            </T>
            <T v="bodySm" style={{ color: c.onPrimaryContainer }}>
              Daily plan, streaks and analytics
            </T>
          </View>
          <Icon name="chevron-right" size={26} color={c.onPrimaryContainer} />
        </Pressable>

        <View style={[st.tabs, { borderBottomColor: c.outlineVariant }]}>
          {(['overview', 'timeline', 'photos'] as const).map((k) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.tab, on && { borderBottomColor: c.onSurface }]}>
                <T v="titleMd" style={{ color: on ? c.onSurface : c.onSurfaceVariant }}>
                  {k === 'overview' ? 'Overview' : k === 'timeline' ? 'Timeline' : 'Photos'}
                </T>
              </Pressable>
            );
          })}
        </View>

        {tab === 'overview' ? (
          <>
            <View style={st.grid}>
              <CountCard value={routesInMode.length} label="Saved routes" icon="route" onPress={() => router.push({ pathname: '/saved', params: { tab: 'planned' } })} />
              <CountCard value={activities.length} label="Completed activities" icon="flag" onPress={() => router.push('/timeline')} />
              <CountCard value={counts.places} label="Saved places" icon="place" onPress={() => router.push({ pathname: '/saved', params: { tab: 'places' } })} />
              <CountCard value={routesDone} label="Routes completed" icon="emoji-events" onPress={() => router.push({ pathname: '/saved', params: { tab: 'planned' } })} />
            </View>

            <Header title="Collections" onPress={() => router.push({ pathname: '/saved', params: { tab: 'collections' } })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              <Pressable
                onPress={() => router.push({ pathname: '/saved', params: { tab: 'collections' } })}
                style={[st.collection, st.dashed, { borderColor: c.outline }]}
                accessibilityRole="button"
                accessibilityLabel="Create a collection"
              >
                <Icon name="add" size={26} color={c.onSurfaceVariant} />
                <T v="labelLg" tone="muted">
                  Create new
                </T>
              </Pressable>
              {collections.map((col) => (
                <Pressable key={col.id} onPress={() => router.push(`/collection/${col.id}`)} style={[st.collection, { backgroundColor: c.surfaceContainer }]} accessibilityRole="button">
                  <Icon name="folder-open" size={26} color={c.primary} />
                  <T v="labelLg" numberOfLines={2} style={{ textAlign: 'center' }}>
                    {col.name}
                  </T>
                  <T v="labelSm" tone="muted">{`${col.itemCount} item${col.itemCount === 1 ? '' : 's'}`}</T>
                </Pressable>
              ))}
            </ScrollView>

            <Header title="Statistics" onPress={() => router.push('/stats')} />
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Activities" value={String(totals?.activities ?? 0)} />
              <Stat label="Distance" value={f.distance(totals?.distance ?? 0)} />
              <Stat label="Time" value={f.duration(totals?.movingTime ?? 0)} />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Climb" value={f.elevation(totals?.gain ?? 0)} />
              <Stat label="Main sport" value={sport.short} />
              <View style={{ flex: 1 }} />
            </View>
            {shownTracks.length ? (
              <View style={{ height: 200, borderRadius: radii.md, overflow: 'hidden' }}>
                <TrailMap
                  key={mode}
                  ref={statsMap}
                  still
                  showUser={false}
                  initialCenter={allPoints[0]}
                  initialZoom={11}
                  lines={shownTracks.slice(0, 60).map((t) => ({ id: t.id, points: t.points, color: "#C2185B", width: 3 }))}
                />
                <View style={{ position: 'absolute', right: spacing.sm, top: spacing.sm }}>
                  <IconButton icon="open-in-full" label="Open statistics" filled onPress={() => router.push('/stats')} />
                </View>
              </View>
            ) : (
              <T tone="muted">Your recorded activities will appear on a map here.</T>
            )}
            {shownTracks.length && focus.partial ? (
              <T v="bodySm" tone="muted">
                Your activities are far apart, so the map shows the area of your latest one.
              </T>
            ) : null}

            <ListRow icon="settings" title="Settings and tools" subtitle="Statistics, offline maps, GPX, privacy and more" onPress={() => router.push('/settings')} />
          </>
        ) : null}

        {tab === 'timeline' ? (
          activities.length ? (
            <>
              <Button label="Open full timeline" kind="outline" icon="timeline" onPress={() => router.push('/timeline')} />
              <Timeline activities={activities} />
            </>
          ) : (
            <View style={[st.empty, { borderColor: c.outlineVariant }]}>
              <T>No activities yet. Record one from the Record tab, or import a GPX file.</T>
            </View>
          )
        ) : null}

        {tab === 'photos' ? (
          shownPhotos.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {shownPhotos.map((p) => (
                <Pressable key={p.id} onPress={() => router.push(`/activity/${p.activityId}`)} accessibilityRole="imagebutton" accessibilityLabel={p.caption || 'Activity photo'}>
                  <Image source={{ uri: p.path }} style={{ width: photoSize, height: photoSize, borderRadius: radii.sm, backgroundColor: c.surfaceContainer }} />
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={[st.empty, { borderColor: c.outlineVariant }]}>
              <T>{photos.length ? `No photos from ${MODE_INFO[mode].label.toLowerCase()} activities. Change the app mode in Settings to see the others.` : 'No photos yet. Add photos to an activity from its page.'}</T>
            </View>
          )
        ) : null}
      </RevealScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  progressCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.xl },
  progressIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 64, height: 64, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  edit: { position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.base, borderWidth: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  count: { flexBasis: '48%', flexGrow: 1, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  collection: { width: 140, height: 140, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed' },
  sportIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radii.md, padding: spacing.lg },
});
