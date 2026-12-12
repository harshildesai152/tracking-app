import type { Activity, ActivityPhoto, Collection, Totals } from '@tracking/db';
import type { LatLng } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Icon, IconButton, ListRow, SectionTitle, T, toneColor, type IconName } from '../../components/ui';
import { relativeDay, useFormat } from '../../lib/format';
import { deletePhotoFile, pickPhoto } from '../../lib/photos';
import { isCycling, SPORT_INFO } from '../../lib/sports';
import { useApp, useColors } from '../../state/app';

type Tab = 'overview' | 'timeline' | 'photos';

const LINKS: Array<{ icon: IconName; title: string; subtitle: string; href: Href }> = [
  { icon: 'bar-chart', title: 'Statistics', subtitle: 'Monthly and yearly totals, personal records', href: '/stats' },
  { icon: 'build', title: 'Gear', subtitle: 'Bikes and shoes, distance and service reminders', href: '/gear' },
  { icon: 'cloud-download', title: 'Offline maps', subtitle: 'Download map areas for use without signal', href: '/offline' },
  { icon: 'file-upload', title: 'GPX import and export', subtitle: 'Bring routes and activities in or out', href: '/gpx' },
  { icon: 'sos', title: 'SOS and emergency card', subtitle: 'Your position, emergency number and contact', href: '/sos' },
  { icon: 'share', title: 'Share my location', subtitle: 'Send your current position once', href: '/share-location' },
  { icon: 'local-fire-department', title: 'Fitness level', subtitle: 'Makes time estimates fit your pace', href: '/settings/fitness' },
  { icon: 'record-voice-over', title: 'Voice navigation', subtitle: 'Voice, volume and how often it speaks', href: '/settings/voice' },
  { icon: 'privacy-tip', title: 'Privacy zone', subtitle: 'Hide the start and end near your home', href: '/settings/privacy' },
];

const VERB: Record<Activity['sport'], string> = {
  hiking: 'went hiking',
  walking: 'went for a walk',
  running: 'went running',
  'road-cycling': 'went for a road ride',
  'gravel-cycling': 'went for a gravel ride',
  'mountain-biking': 'went mountain biking',
  trekking: 'went trekking',
};

function CountCard({ value, label, icon, onPress }: { value: number; label: string; icon: IconName; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${value} ${label}`} style={[st.count, { backgroundColor: c.surfaceContainer }]}>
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

/** The activity's own track on a small map that can't be moved, with start and end letters. */
function TrackMap({ activityId, height = 190 }: { activityId: string; height?: number }) {
  const { repos, colors: c } = useApp();
  const map = useRef<TrailMapHandle>(null);
  const [segs, setSegs] = useState<LatLng[][]>([]);
  useEffect(() => {
    repos.activities.segments(activityId).then((s) => setSegs(s.filter((x) => x.length > 1)));
  }, [repos, activityId]);
  const all = useMemo(() => segs.flat(), [segs]);
  useEffect(() => {
    if (all.length) setTimeout(() => map.current?.fitTo(all, 36), 300);
  }, [all]);
  const first = all[0];
  const last = all[all.length - 1];
  return (
    <View style={{ height, borderRadius: radii.md, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
      {all.length ? (
        <TrailMap
          ref={map}
          still
          showUser={false}
          initialCenter={first}
          initialZoom={13}
          lines={segs.map((s, i) => ({ id: `t${i}`, points: s, color: c.tertiary, width: 4 }))}
          pins={[
            ...(first ? [{ id: 'a', at: first, color: c.primary, children: <Letter letter="A" color={c.primary} /> }] : []),
            ...(last && all.length > 1 ? [{ id: 'b', at: last, color: c.secondary, children: <Letter letter="B" color={c.secondary} /> }] : []),
          ]}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T tone="muted">No GPS track</T>
        </View>
      )}
    </View>
  );
}

function Letter({ letter, color }: { letter: string; color: string }) {
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: color, borderColor: '#FFFFFF', borderWidth: 2, alignItems: 'center', justifyContent: 'center' }}>
      <T v="labelMd" style={{ color: '#FFFFFF' }}>
        {letter}
      </T>
    </View>
  );
}

function TimelineCard({ a }: { a: Activity }) {
  const c = useColors();
  const f = useFormat();
  const info = SPORT_INFO[a.sport];
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={[st.sportIcon, { backgroundColor: toneColor(c, info.tone) }]}>
          <Icon name={info.icon} size={22} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <T v="titleMd">{`You ${VERB[a.sport]}.`}</T>
          <T v="bodySm" tone="muted">
            {relativeDay(a.startedAt)}
          </T>
        </View>
        <Icon name={a.visibility === 'public' ? 'public' : 'lock-outline'} size={20} color={c.onSurfaceVariant} />
      </View>
      <Pressable onPress={() => router.push(`/activity/${a.id}`)} accessibilityRole="button" accessibilityLabel={`Open ${a.name}`} style={{ gap: spacing.md }}>
        <T v="headlineSm">{a.name}</T>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Time" value={f.duration(a.movingTime || a.elapsed)} />
          <Stat label="Distance" value={f.distance(a.distance)} />
          <Stat label={isCycling(a.sport) ? 'Speed' : 'Pace'} value={isCycling(a.sport) ? f.speed(a.averageSpeed) : f.pace(a.averageSpeed)} />
          <Stat label="Climb" value={f.elevation(a.gain)} />
        </View>
        <TrackMap activityId={a.id} />
      </Pressable>
    </View>
  );
}

export default function ProfileScreen() {
  const { repos, settings, setSetting, dark, dataVersion, colors: c } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('overview');
  const [totals, setTotals] = useState<Totals | null>(null);
  const [counts, setCounts] = useState({ routes: 0, places: 0, done: 0 });
  const [collections, setCollections] = useState<Collection[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [shown, setShown] = useState(8);
  const [photos, setPhotos] = useState<ActivityPhoto[]>([]);
  const [tracks, setTracks] = useState<Array<{ id: string; points: LatLng[] }>>([]);
  const statsMap = useRef<TrailMapHandle>(null);

  useEffect(() => {
    repos.stats.totals().then(setTotals);
    Promise.all([repos.routes.list({ limit: 10_000 }), repos.places.list(), repos.stats.completedRoutes()]).then(([r, p, d]) => setCounts({ routes: r.length, places: p.length, done: d }));
    repos.collections.list().then(setCollections);
    repos.activities.list({ limit: 500 }).then((a) => setActivities(a.filter((x) => x.status === 'finished')));
    repos.activities.allPhotos().then(setPhotos);
    repos.activities.allTracks(6).then(setTracks);
  }, [repos, dataVersion]);

  const allPoints = useMemo(() => tracks.flatMap((t) => t.points), [tracks]);
  useEffect(() => {
    if (allPoints.length && tab === 'overview') setTimeout(() => statsMap.current?.fitTo(allPoints, 32), 400);
  }, [allPoints, tab]);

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
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.page, paddingBottom: spacing.section * 2, gap: spacing.lg }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
          <IconButton icon={dark ? 'light-mode' : 'dark-mode'} label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onPress={() => setSetting('theme', dark ? 'light' : 'dark')} filled />
          <IconButton icon="ios-share" label="Share my totals" onPress={shareSummary} filled />
          <IconButton icon="settings" label="Settings" onPress={() => router.push('/settings')} filled />
        </View>

        <View style={{ gap: spacing.sm }}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Change profile photo" style={{ alignSelf: 'flex-start' }}>
            <View style={[st.avatar, { backgroundColor: c.primaryContainer }]}>
              {settings.profilePhoto ? (
                <Image source={{ uri: settings.profilePhoto }} style={StyleSheet.absoluteFill} />
              ) : (
                <T v="displayLg" style={{ color: c.onPrimaryContainer }}>
                  {(settings.profileName.trim()[0] ?? '?').toUpperCase()}
                </T>
              )}
            </View>
            <View style={[st.edit, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
              <Icon name="edit" size={16} color={c.onSurface} />
            </View>
          </Pressable>
          <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Change your name in Settings">
            <T v="headlineLg">{name}</T>
            {!settings.profileName ? (
              <T v="bodySm" tone="muted">
                Tap to add your name
              </T>
            ) : null}
          </Pressable>
          <View style={[st.tag, { borderColor: c.outlineVariant, backgroundColor: c.surfaceContainerLowest }]}>
            <Icon name={sport.icon} size={16} color={c.onSurface} />
            <T v="labelMd">{sport.label}</T>
          </View>
          <T v="bodySm" tone="muted">
            Everything here is stored on this phone.
          </T>
        </View>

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
              <CountCard value={counts.routes} label="Saved routes" icon="route" onPress={() => router.push({ pathname: '/saved', params: { tab: 'planned' } })} />
              <CountCard value={activities.length} label="Completed activities" icon="flag" onPress={() => router.push({ pathname: '/saved', params: { tab: 'done' } })} />
              <CountCard value={counts.places} label="Saved places" icon="place" onPress={() => router.push({ pathname: '/saved', params: { tab: 'places' } })} />
              <CountCard value={counts.done} label="Routes completed" icon="emoji-events" onPress={() => router.push({ pathname: '/saved', params: { tab: 'planned' } })} />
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
            {tracks.length ? (
              <View style={{ height: 200, borderRadius: radii.md, overflow: 'hidden' }}>
                <TrailMap
                  ref={statsMap}
                  still
                  showUser={false}
                  initialCenter={allPoints[0]}
                  initialZoom={11}
                  lines={tracks.slice(0, 60).map((t) => ({ id: t.id, points: t.points, color: "#C2185B", width: 3 }))}
                />
                <View style={{ position: 'absolute', right: spacing.sm, top: spacing.sm }}>
                  <IconButton icon="open-in-full" label="Open statistics" filled onPress={() => router.push('/stats')} />
                </View>
              </View>
            ) : (
              <T tone="muted">Your recorded activities will appear on a map here.</T>
            )}

            <SectionTitle>Tools and settings</SectionTitle>
            {LINKS.map((l) => (
              <ListRow key={l.title} icon={l.icon} title={l.title} subtitle={l.subtitle} onPress={() => router.push(l.href)} />
            ))}
          </>
        ) : null}

        {tab === 'timeline' ? (
          activities.length ? (
            <>
              {activities.slice(0, shown).map((a, i) => (
                <View key={a.id} style={{ gap: spacing.lg }}>
                  {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.outlineVariant }} /> : null}
                  <TimelineCard a={a} />
                </View>
              ))}
              {activities.length > shown ? <Button label="Show more" kind="tonal" onPress={() => setShown((n) => n + 8)} /> : null}
            </>
          ) : (
            <View style={[st.empty, { borderColor: c.outlineVariant }]}>
              <T>No activities yet. Record one from the Record tab, or import a GPX file.</T>
            </View>
          )
        ) : null}

        {tab === 'photos' ? (
          photos.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {photos.map((p) => (
                <Pressable key={p.id} onPress={() => router.push(`/activity/${p.activityId}`)} accessibilityRole="imagebutton" accessibilityLabel={p.caption || 'Activity photo'}>
                  <Image source={{ uri: p.path }} style={{ width: photoSize, height: photoSize, borderRadius: radii.sm, backgroundColor: c.surfaceContainer }} />
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={[st.empty, { borderColor: c.outlineVariant }]}>
              <T>No photos yet. Add photos to an activity from its page.</T>
            </View>
          )
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  avatar: { width: 96, height: 96, borderRadius: 48, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  edit: { position: 'absolute', right: -2, bottom: -2, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radii.base, borderWidth: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  count: { flexBasis: '48%', flexGrow: 1, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  collection: { width: 140, height: 140, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm },
  dashed: { borderWidth: 1.5, borderStyle: 'dashed' },
  sportIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radii.md, padding: spacing.lg },
});
