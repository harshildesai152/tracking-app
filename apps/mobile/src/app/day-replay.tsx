import { haversine, type LatLng, type TrackPoint } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileChart } from '../components/ProfileChart';
import { Letter } from '../components/TrackMap';
import { TrailMap, type MapLine, type TrailMapHandle } from '../components/TrailMap';
import { Chip, Empty, IconButton, T } from '../components/ui';
import { useFormat } from '../lib/format';
import { activityColor } from '../lib/routeColor';
import { SPORT_INFO } from '../lib/sports';
import { trackLines } from '../lib/trackLines';
import { useApp } from '../state/app';

/** One point of the day, in clock order across all of its activities. */
interface DayPoint extends LatLng {
  time: number;
  /** Which activity of the day it belongs to. */
  part: number;
  /** Metres travelled since the day's first activity started. */
  d: number;
  /** m/s, or undefined while standing still. */
  speed?: number;
}

const STILL = 0.5;

function dayPoints(tracks: readonly TrackPoint[][][]): DayPoint[] {
  const out: DayPoint[] = [];
  let d = 0;
  tracks.forEach((segments, part) => {
    let prev: TrackPoint | undefined;
    for (const seg of segments) {
      prev = undefined;
      for (const p of seg) {
        if (p.time === undefined) continue;
        const step = prev ? haversine(prev, p) : 0;
        d += step;
        const dt = prev?.time !== undefined ? (p.time - prev.time) / 1000 : 0;
        const v = p.speed ?? (dt > 0 ? step / dt : undefined);
        out.push({ lat: p.lat, lon: p.lon, time: p.time, part, d, ...(v !== undefined && v >= STILL ? { speed: v } : {}) });
        prev = p;
      }
    }
  });
  return out;
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * A whole day played back on one map: every recording of the day in time order, joined by
 * dashed lines where you were not recording, with a marker that moves along them.
 */
export default function DayReplay() {
  const { ids } = useLocalSearchParams<{ ids: string }>();
  const { repos, colors: c } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [acts, setActs] = useState<Activity[] | null>(null);
  const [tracks, setTracks] = useState<TrackPoint[][][]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(false);

  useEffect(() => {
    (async () => {
      const list: Activity[] = [];
      for (const id of (ids ?? '').split(',').filter(Boolean)) {
        const a = await repos.activities.get(id);
        if (a) list.push(a);
      }
      list.sort((x, y) => x.startedAt - y.startedAt);
      const segs: TrackPoint[][][] = [];
      for (const a of list) segs.push(await repos.activities.segments(a.id));
      setActs(list);
      setTracks(segs);
    })().catch(() => setActs([]));
  }, [ids, repos]);

  const points = useMemo(() => dayPoints(tracks), [tracks]);
  const n = points.length;
  useEffect(() => {
    if (n > 1) setTimeout(() => map.current?.fitTo(points, 60), 350);
  }, [n, points]);

  useEffect(() => {
    if (!playing || n < 2) return;
    const step = Math.max(1, Math.round((n / 500) * speed));
    const timer = setInterval(() => {
      setCursor((i) => {
        const next = (i ?? -1) + step;
        if (next >= n - 1) {
          setPlaying(false);
          return n - 1;
        }
        return next;
      });
    }, 50);
    return () => clearInterval(timer);
  }, [playing, n, speed]);

  const at = cursor != null ? points[cursor] : undefined;
  useEffect(() => {
    if (follow && at) map.current?.panTo(at);
  }, [follow, at]);

  const lines = useMemo<MapLine[]>(() => {
    if (!acts) return [];
    const out: MapLine[] = [];
    const upTo = at?.time;
    tracks.forEach((segs, i) => {
      const a = acts[i]!;
      const color = activityColor(a);
      if (upTo === undefined) out.push(...trackLines(segs, color, { id: `a${i}-`, arrows: true }));
      else {
        out.push(...trackLines(segs, color, { id: `a${i}-all-`, width: 4, opacity: 0.35 }));
        const done = segs.map((s) => s.filter((p) => p.time !== undefined && p.time <= upTo));
        out.push(...trackLines(done, color, { id: `a${i}-done-`, arrows: true }));
      }
      // Where you went between two recordings is not known, so it is a dashed straight line.
      const next = tracks[i + 1];
      const end = segs.flat().at(-1);
      const start = next?.flat()[0];
      if (end && start && haversine(end, start) > 30) out.push({ id: `link${i}`, points: [end, start], color: c.outline, width: 2, dashed: true });
    });
    return out;
  }, [acts, tracks, at, c.outline]);

  if (acts === null) return <View style={{ flex: 1, backgroundColor: c.surface }} />;
  if (n < 2)
    return (
      <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top + spacing.lg }}>
        <IconButton icon="arrow-back" label="Back" onPress={() => router.back()} />
        <Empty icon="timeline" title="Nothing to play" body="These activities have no recorded times to play back." />
      </View>
    );

  const first = points[0]!;
  const last = points[n - 1]!;
  const current = at ? acts[at.part] : undefined;
  const total = acts.reduce((s, a) => s + a.distance, 0);
  const cells = [
    { label: 'Time', value: clock(at?.time ?? last.time) },
    { label: 'Activity', value: current ? SPORT_INFO[current.sport].label : `${acts.length}` },
    { label: 'Speed', value: at ? (at.speed !== undefined ? f.speed(at.speed) : 'Stopped') : '–' },
    { label: 'So far', value: f.distance(at ? at.d : total) },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <TrailMap
        ref={map}
        initialCenter={first}
        showUser={false}
        compassTop={insets.top + 64}
        lines={lines}
        pins={[
          ...acts.map((a, i) => {
            const p = tracks[i]?.flat()[0];
            return p ? { id: `start-${a.id}`, at: p, color: activityColor(a), children: <Letter letter={String(i + 1)} color={activityColor(a)} />, onPress: () => router.push(`/activity/${a.id}`) } : null;
          }).filter((p) => p !== null),
          ...(at ? [{ id: 'cursor', at, color: c.onSurface, children: <View style={[st.cursor, { backgroundColor: current ? activityColor(current) : c.primary }]} /> }] : []),
        ]}
      />

      <View style={[st.top, { top: insets.top + spacing.sm }]}>
        <IconButton icon="arrow-back" label="Back" filled onPress={() => router.back()} />
        <View style={[st.title, { backgroundColor: c.surfaceContainerLowest }]}>
          <T v="titleMd" numberOfLines={1}>
            {new Date(first.time).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}
          </T>
          <T v="bodySm" tone="muted" numberOfLines={1}>
            {`${acts.length} ${acts.length === 1 ? 'activity' : 'activities'} • ${f.distance(total)} • ${clock(first.time)} to ${clock(last.time)}`}
          </T>
        </View>
        <IconButton icon="fit-screen" label="Show the whole day" filled onPress={() => map.current?.fitTo(points, 60)} />
      </View>

      <View style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
        <View style={st.row}>
          {cells.map((cell) => (
            <View key={cell.label} style={{ flex: 1, minWidth: 0 }}>
              <T v="labelSm" tone="muted" numberOfLines={1}>
                {cell.label}
              </T>
              <T v="titleMd" numberOfLines={1}>
                {cell.value}
              </T>
            </View>
          ))}
        </View>
        <ProfileChart
          xs={points.map((p) => p.time - first.time)}
          ys={points.map((p) => p.speed)}
          height={130}
          color={c.primary}
          fill={false}
          minSpan={0.5}
          yFormat={(v) => `${Math.round(v * (f.units === 'imperial' ? 2.23694 : 3.6))}`}
          xFormat={(v) => clock(first.time + v)}
          cursor={cursor}
          onScrub={(i) => {
            setPlaying(false);
            setCursor(i);
          }}
          emptyText="No speeds were recorded."
          label="Speed through the day"
        />
        <View style={st.row}>
          <IconButton
            icon={playing ? 'pause' : 'play-arrow'}
            label={playing ? 'Pause the day' : 'Play the day'}
            filled
            onPress={() => {
              if (!playing && (cursor == null || cursor >= n - 1)) setCursor(0);
              setPlaying((p) => !p);
            }}
          />
          {[1, 2, 4, 8].map((x) => (
            <Chip key={x} label={`${x}×`} selected={speed === x} onPress={() => setSpeed(x)} />
          ))}
          <View style={{ flex: 1 }} />
          <Chip label="Follow" icon="my-location" selected={follow} onPress={() => setFollow((v) => !v)} />
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', left: spacing.md, right: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, minWidth: 0, borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, elevation: 3 },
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cursor: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#FFFFFF', elevation: 4 },
});
