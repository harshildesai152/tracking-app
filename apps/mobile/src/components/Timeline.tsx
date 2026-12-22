import { isMotorised } from '@tracking/core';
import type { Activity, ActivityPhoto, ActivityStop } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFormat } from '../lib/format';
import { stopTitle, usePlaceNames, useStopPlaces } from '../lib/places';
import { activityColor } from '../lib/routeColor';
import { SPORT_INFO, usesSpeed } from '../lib/sports';
import { useApp } from '../state/app';
import { TrackMap } from './TrackMap';
import { Button, Chip, Icon, T, toneColor } from './ui';

const VERB: Record<Activity['sport'], string> = {
  hiking: 'went hiking',
  walking: 'went for a walk',
  running: 'went running',
  'road-cycling': 'went for a road ride',
  'gravel-cycling': 'went for a gravel ride',
  'mountain-biking': 'went mountain biking',
  trekking: 'went trekking',
  car: 'went for a drive',
  'two-wheeler': 'went for a ride',
  transit: 'took a train or bus',
};

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function dayLabel(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(new Date(now)) - startOf(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

type StopInfo = { stops: ActivityStop[]; photos: ActivityPhoto[] };

/** Stops between the start and the end of one timeline entry, with their photos. */
function StopRows({ info, stopPlaces }: { info: StopInfo; stopPlaces: Record<string, string> }) {
  const { colors: c } = useApp();
  return (
    <>
      {info.stops.map((x, i) => {
        const own = info.photos.filter((p) => p.stopId === x.id);
        const title = stopTitle(x, i, stopPlaces[x.id]);
        return (
          <View key={x.id} style={{ gap: 4 }}>
            <Pressable onPress={() => router.push(`/stop/${x.id}`)} accessibilityRole="button" accessibilityLabel={`Stop ${i + 1}, ${title}`} style={st.place}>
              <View style={[st.letter, { backgroundColor: c.tertiary }]}>
                <T v="labelSm" style={{ color: '#FFFFFF' }}>
                  {String(i + 1)}
                </T>
              </View>
              <T v="bodyMd" numberOfLines={1} style={{ flex: 1 }}>
                {title}
              </T>
              <T v="bodySm" tone="muted">
                {clock(x.arrivedAt)}
              </T>
            </Pressable>
            {own.length ? (
              <ScrollView horizontal contentContainerStyle={{ gap: 6, paddingLeft: 28 }}>
                {own.map((p) => (
                  <Pressable key={p.id} onPress={() => router.push(`/stop/${x.id}`)} accessibilityLabel={`Photo at ${title}`}>
                    <Image source={{ uri: p.path }} style={st.thumb} />
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

function Entry({ a, place, last, showMap, stopInfo, stopPlaces, showGroup = false }: { a: Activity; place?: { start: string; end: string }; last: boolean; showMap: boolean; stopInfo?: StopInfo; stopPlaces: Record<string, string>; showGroup?: boolean }) {
  const { colors: c, settings } = useApp();
  const f = useFormat();
  const info = SPORT_INFO[a.sport];
  const tone = toneColor(c, info.tone);
  const end = a.endedAt ?? a.startedAt + a.elapsed;
  const speed = usesSpeed(a.sport);
  const waiting = settings.allowOnlineServices ? 'Finding place…' : 'Place names need online services';
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <View style={{ width: 52, alignItems: 'center' }}>
        <T v="labelMd">{clock(a.startedAt)}</T>
        <View style={[st.dot, { backgroundColor: tone }]}>
          <Icon name={info.icon} size={16} color="#FFFFFF" />
        </View>
        {!last ? <View style={[st.rail, { backgroundColor: c.outlineVariant }]} /> : null}
      </View>
      <Pressable
        onPress={() => router.push(`/activity/${a.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${a.name}`}
        style={[st.card, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="bodySm" tone="muted">{`You ${VERB[a.sport]}.`}</T>
            <T v="titleMd" numberOfLines={1}>
              {a.name}
            </T>
          </View>
          <View style={[st.chip, { backgroundColor: c.surfaceContainer }]}>
            <Icon name={info.icon} size={14} color={c.onSurface} />
            <T v="labelSm">{isMotorised(a.sport) ? info.label : info.short}</T>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="schedule" size={16} color={c.onSurfaceVariant} />
          <T v="bodySm">{`${clock(a.startedAt)} to ${clock(end)} • ${f.duration(a.elapsed)}`}</T>
        </View>

        <View style={{ gap: 4 }}>
          <View style={st.place}>
            <View style={[st.letter, { backgroundColor: c.primary }]}>
              <T v="labelSm" style={{ color: '#FFFFFF' }}>
                A
              </T>
            </View>
            <T v="bodyMd" numberOfLines={1} style={{ flex: 1 }} tone={place ? undefined : 'muted'}>
              {place?.start ?? waiting}
            </T>
          </View>
          {stopInfo?.stops.length ? <StopRows info={stopInfo} stopPlaces={stopPlaces} /> : null}
          <View style={st.place}>
            <View style={[st.letter, { backgroundColor: c.secondary }]}>
              <T v="labelSm" style={{ color: '#FFFFFF' }}>
                B
              </T>
            </View>
            <T v="bodyMd" numberOfLines={1} style={{ flex: 1 }} tone={place ? undefined : 'muted'}>
              {place?.end ?? waiting}
            </T>
          </View>
        </View>

        <View style={{ flexDirection: 'row' }}>
          <Stat label="Distance" value={f.distance(a.distance)} />
          <Stat label={speed ? 'Avg speed' : 'Pace'} value={speed ? f.speed(a.averageSpeed) : f.pace(a.averageSpeed)} />
          {isMotorised(a.sport) ? <Stat label="Top speed" value={f.speed(a.maxSpeed)} /> : <Stat label="Climb" value={f.elevation(a.gain)} />}
        </View>
        {showMap ? <TrackMap activityId={a.id} height={150} color={activityColor(a)} withGroup={showGroup} /> : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Pressable
            onPress={() => router.push(`/activity/map/${a.id}?view=elevation`)}
            accessibilityRole="button"
            accessibilityLabel={`Replay ${a.name} on the map`}
            style={[st.link, { borderColor: c.outlineVariant }]}
          >
            <Icon name="play-circle-outline" size={18} color={c.primary} />
            <T v="labelMd" tone="primary">
              Replay on map
            </T>
          </Pressable>
          <Pressable
            onPress={() => router.push(`/activity/map/${a.id}?view=pace`)}
            accessibilityRole="button"
            accessibilityLabel={`${speed ? 'Speed' : 'Pace'} profile of ${a.name}`}
            style={[st.link, { borderColor: c.outlineVariant }]}
          >
            <Icon name="show-chart" size={18} color={c.primary} />
            <T v="labelMd" tone="primary">
              {speed ? 'Speed profile' : 'Pace profile'}
            </T>
          </Pressable>
        </View>
      </Pressable>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="labelSm" tone="muted">
        {label}
      </T>
      <T v="titleMd">{value}</T>
    </View>
  );
}

/** Recorded activities, newest first, grouped by day with start and end times and places. */
export function Timeline({ activities, pageSize = 8, showMaps = true, showGroup = false }: { activities: readonly Activity[]; pageSize?: number; showMaps?: boolean; showGroup?: boolean }) {
  const { colors: c } = useApp();
  const f = useFormat();
  const [count, setCount] = useState(pageSize);
  const visible = useMemo(() => [...activities].sort((x, y) => y.startedAt - x.startedAt).slice(0, count), [activities, count]);
  const places = usePlaceNames(visible);
  const { repos, dataVersion } = useApp();
  const [stopInfo, setStopInfo] = useState<Record<string, StopInfo>>({});
  const visibleKey = visible.map((a) => a.id).join(',');
  useEffect(() => {
    let live = true;
    (async () => {
      const out: Record<string, StopInfo> = {};
      for (const a of visible) {
        // Finds stops where older activities stood still, once each.
        const stops = await repos.activities.scanStops(a.id);
        out[a.id] = { stops, photos: stops.length ? (await repos.activities.photos(a.id)).filter((p) => p.stopId) : [] };
      }
      if (live) setStopInfo(out);
    })().catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey, repos, dataVersion]);
  const allStops = useMemo(() => Object.values(stopInfo).flatMap((x) => x.stops), [stopInfo]);
  const stopPlaces = useStopPlaces(allStops);
  const days = useMemo(() => {
    const out: Array<{ key: string; label: string; items: Activity[] }> = [];
    for (const a of visible) {
      const k = dayKey(a.startedAt);
      const last = out[out.length - 1];
      if (last?.key === k) last.items.push(a);
      else out.push({ key: k, label: dayLabel(a.startedAt), items: [a] });
    }
    return out;
  }, [visible]);

  return (
    <View style={{ gap: spacing.lg }}>
      {days.map((d) => (
        <View key={d.key} style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <T v="titleLg">{d.label}</T>
            <T v="bodySm" tone="muted">{`${d.items.length} ${d.items.length === 1 ? 'activity' : 'activities'} • ${f.distance(d.items.reduce((s, a) => s + a.distance, 0))}`}</T>
          </View>
          <Chip
            label={d.items.length > 1 ? 'Play the whole day' : 'Play on map'}
            icon="play-arrow"
            onPress={() => router.push(`/day-replay?ids=${d.items.map((a) => a.id).join(',')}`)}
          />
          {d.items.map((a, i) => (
            <Entry key={a.id} a={a} place={places[a.id]} last={i === d.items.length - 1} showMap={showMaps} stopInfo={stopInfo[a.id]} stopPlaces={stopPlaces} showGroup={showGroup} />
          ))}
        </View>
      ))}
      {activities.length > count ? <Button label="Show more" kind="tonal" onPress={() => setCount((n) => n + pageSize)} /> : null}
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.outlineVariant }} />
    </View>
  );
}

const st = StyleSheet.create({
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  rail: { width: 2, flex: 1, marginTop: 4, borderRadius: 1 },
  card: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.base },
  place: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radii.base, borderWidth: 1 },
  letter: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 64, height: 64, borderRadius: radii.base },
});
