import { countRounds, roundAt, STATS_VERSION, usableMatchedLine, type LatLng, type TrackPoint } from '@tracking/core';
import type { Activity, ActivityStop } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileChart } from '../../../components/ProfileChart';
import { Letter } from '../../../components/TrackMap';
import { TrailMap, type TrailMapHandle } from '../../../components/TrailMap';
import { Chip, Empty, IconButton, Segmented, T } from '../../../components/ui';
import { axisDistance, clockLabel, paceLabel, useActivityAnalysis } from '../../../lib/activityAnalysis';
import { useFormat } from '../../../lib/format';
import { activityColor } from '../../../lib/routeColor';
import { SPEED_COLORS, speedLines, trackLines } from '../../../lib/trackLines';
import { SPORT_INFO } from '../../../lib/sports';
import { useApp } from '../../../state/app';

type View2 = 'elevation' | 'pace';

/**
 * The activity on a full-screen map with its elevation or pace profile underneath.
 * Dragging along the chart, stepping, or playing it back moves a marker along the
 * recorded line, with the time, distance and value at that point.
 */
export default function ActivityMap() {
  const { id, view: initialView } = useLocalSearchParams<{ id: string; view?: string }>();
  const { repos, colors: c } = useApp();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [a, setA] = useState<Activity | null | undefined>(undefined);
  const [segments, setSegments] = useState<TrackPoint[][]>([]);
  const [view, setView] = useState<View2>(initialView === 'pace' ? 'pace' : 'elevation');
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [stops, setStops] = useState<ActivityStop[]>([]);
  const [matched, setMatched] = useState<LatLng[][] | null>(null);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(false);
  const [bySpeed, setBySpeed] = useState(false);
  const speedColoured = useMemo(() => (bySpeed ? speedLines(segments) : []), [bySpeed, segments]);

  useEffect(() => {
    (async () => {
      let x = await repos.activities.get(id);
      if (x && x.status === 'finished' && x.statsVersion < STATS_VERSION) x = (await repos.activities.refreshStats(id)) ?? x;
      setA(x);
      if (x) setSegments(await repos.activities.segments(id));
      if (x) setMatched(await repos.activities.matchedLine(id));
      if (x) setStops(await repos.activities.scanStops(id));
    })();
  }, [id, repos]);

  const an = useActivityAnalysis(a, segments, f.units);
  const all = useMemo(() => segments.flat(), [segments]);
  // Laps of the same loop, shown once there are at least two.
  const rounds = useMemo(() => {
    const r = an ? countRounds(an.series) : null;
    return r && r.count >= 2 ? r : null;
  }, [an]);
  useEffect(() => {
    if (all.length) setTimeout(() => map.current?.fitTo(all, 60), 350);
  }, [all]);

  // Playback: walk the marker along the activity in about 20 seconds at 1×, faster at 2×, 4× and 8×.
  const n = an?.series.length ?? 0;
  useEffect(() => {
    if (!playing || n < 2) return;
    const step = Math.max(1, Math.round((n / 400) * speed));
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

  // Keep the marker in view while it plays, if asked to.
  const followAt = follow && cursor != null ? an?.series[cursor] : undefined;
  useEffect(() => {
    if (followAt) map.current?.panTo(followAt);
  }, [followAt]);
  // The part already travelled is drawn bold, the rest faded, so the replay reads like a timeline.
  const travelled = useMemo(() => {
    if (cursor == null || !an) return null;
    const upTo = an.series[cursor];
    if (!upTo) return null;
    return segments.map((seg) => seg.filter((p) => p.time === undefined || upTo.time === undefined || p.time <= upTo.time));
  }, [cursor, an, segments]);
  // A road match that covers only part of the walk would hide the rest, so it falls back to the recording.
  const roadLine = useMemo(() => (a?.showMatched ? usableMatchedLine(segments, matched) : null), [a?.showMatched, segments, matched]);

  if (a === undefined) return <View style={{ flex: 1, backgroundColor: c.surface }} />;
  if (a === null || !an)
    return (
      <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: insets.top + spacing.lg }}>
        <IconButton icon="arrow-back" label="Back" onPress={() => router.back()} />
        <Empty icon="map" title={a === null ? 'Activity not found' : 'No track to show'} body={a === null ? 'It may have been deleted.' : 'This activity has fewer than two points.'} />
      </View>
    );

  const color = activityColor(a);
  const s = cursor != null ? an.series[cursor] : undefined;
  const first = all[0];
  const last = all[all.length - 1];
  const lastSample = an.series[an.series.length - 1]!;
  const speedSport = an.speedSport;
  const nudge = (k: number) => {
    setPlaying(false);
    setCursor((i) => Math.min(n - 1, Math.max(0, (i ?? 0) + k * Math.max(1, Math.round(n / 100)))));
  };

  const cells =
    view === 'elevation'
      ? [
          { label: s ? 'Time' : 'Total time', value: clockLabel(s ? s.t : lastSample.t) },
          { label: 'Distance', value: axisDistance(s ? s.d : lastSample.d, f.units) },
          { label: s ? 'Climbed' : 'Climb', value: f.elevation(s ? (an.climb[cursor!] ?? 0) : a.gain) },
          { label: s ? 'Grade' : 'Height', value: s ? (s.grade !== undefined ? `${Math.round(s.grade)}%` : '–') : a.maxEle != null ? `↑ ${f.elevation(a.maxEle)}` : '–' },
        ]
      : [
          { label: s ? 'Time' : 'Total time', value: clockLabel(s ? s.t : lastSample.t) },
          { label: 'Distance', value: axisDistance(s ? s.d : lastSample.d, f.units) },
          {
            label: speedSport ? 'Speed' : 'Pace',
            value: s
              ? an.movingSpeed[cursor!] !== undefined
                ? speedSport
                  ? f.speed(an.movingSpeed[cursor!]!)
                  : f.pace(an.movingSpeed[cursor!]!)
                : 'Stopped'
              : speedSport
                ? f.speed(a.averageSpeed)
                : f.pace(a.averageSpeed),
          },
        ];
  const round = rounds && cursor != null ? roundAt(rounds, cursor) : null;
  const footer = s
    ? [round ? `Round ${round} of ${rounds!.count}` : '', s.ele !== undefined ? `Height ${f.elevation(s.ele)}` : '', s.time ? new Date(s.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''].filter(Boolean).join(' • ')
    : 'Drag along the chart to move the marker.';

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <TrailMap
        ref={map}
        initialCenter={first}
        showUser={false}
        compassTop={insets.top + 64}
        lines={
          bySpeed && speedColoured.length
            ? speedColoured
            : travelled
            ? [...trackLines(segments, color, { id: 'all', width: 5, opacity: 0.45 }), ...trackLines(travelled, color, { id: 'done', width: 6, arrows: true })]
            : roadLine
            ? roadLine.map((seg, i) => ({ id: `m${i}`, points: seg, color, width: 5, arrows: true }))
            : trackLines(segments, color, { arrows: true })
        }
        pins={[
          ...(first ? [{ id: 'a', at: first, color: c.primary, children: <Letter letter="A" color={c.primary} /> }] : []),
          ...stops.map((x, i) => ({ id: `stop-${x.id}`, at: x, color: c.tertiary, children: <Letter letter={String(i + 1)} color={c.tertiary} />, onPress: () => router.push(`/stop/${x.id}`) })),
          ...(last && all.length > 1 ? [{ id: 'b', at: last, color: c.secondary, children: <Letter letter="B" color={c.secondary} /> }] : []),
          ...(s
            ? [
                {
                  id: 'cursor',
                  at: s,
                  color,
                  children: <View style={[st.cursor, { backgroundColor: color }]} />,
                },
              ]
            : []),
        ]}
      />

      <View style={[st.top, { top: insets.top + spacing.sm }]}>
        <IconButton icon="arrow-back" label="Back" filled onPress={() => router.back()} />
        <View style={[st.title, { backgroundColor: c.surfaceContainerLowest }]}>
          <T v="titleMd" numberOfLines={1}>
            {a.name}
          </T>
          <T v="bodySm" tone="muted" numberOfLines={1}>
            {`${SPORT_INFO[a.sport].label} • ${f.distance(a.distance)} • ${clockLabel(a.movingTime)} moving${rounds ? ` • ${rounds.count} rounds` : ''}`}
          </T>
        </View>
        <IconButton icon="fit-screen" label="Show the whole track" filled onPress={() => map.current?.fitTo(all, 60)} />
      </View>

      <View style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
        <Segmented<View2>
          options={[
            { key: 'elevation', label: 'Elevation', icon: 'terrain' },
            { key: 'pace', label: speedSport ? 'Speed profile' : 'Pace profile', icon: 'speed' },
          ]}
          value={view}
          onChange={setView}
        />
        <View style={st.cells}>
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
        {view === 'elevation' ? (
          <ProfileChart
            xs={an.series.map((x) => x.d)}
            ys={an.series.map((x) => x.ele)}
            height={170}
            color={c.primary}
            minSpan={20}
            yFormat={(v) => f.elevation(v)}
            xFormat={(v) => axisDistance(v, f.units)}
            cursor={cursor}
            onScrub={(i) => {
              setPlaying(false);
              setCursor(i);
            }}
            emptyText="No elevation was recorded."
            label="Elevation along the activity"
          />
        ) : (
          <ProfileChart
            xs={an.series.map((x) => x.t)}
            ys={an.movingSpeed}
            height={170}
            color={color}
            fill={false}
            minSpan={0.5}
            yFormat={(v) => (speedSport ? `${Math.round(v * (f.units === 'imperial' ? 2.23694 : 3.6))}` : paceLabel(v, f.units))}
            xFormat={(v) => clockLabel(v)}
            cursor={cursor}
            onScrub={(i) => {
              setPlaying(false);
              setCursor(i);
            }}
            emptyText={an.hasTime ? 'Not enough movement to draw a profile.' : 'This activity has no times, so pace cannot be shown.'}
            label={speedSport ? 'Speed over time' : 'Pace over time'}
          />
        )}
        <View style={st.controls}>
          <IconButton icon="chevron-left" label="Step back" onPress={() => nudge(-1)} />
          <IconButton
            icon={playing ? 'pause' : 'play-arrow'}
            label={playing ? 'Pause the replay' : 'Replay the activity'}
            filled
            onPress={() => {
              if (!playing && (cursor == null || cursor >= n - 1)) setCursor(0);
              setPlaying((p) => !p);
            }}
          />
          <IconButton icon="chevron-right" label="Step forward" onPress={() => nudge(1)} />
          <T v="bodySm" tone="muted" style={{ flex: 1, textAlign: 'right' }} numberOfLines={2}>
            {footer}
          </T>
        </View>
        <View style={st.controls}>
          {[1, 2, 4, 8].map((x) => (
            <Chip key={x} label={`${x}×`} selected={speed === x} onPress={() => setSpeed(x)} />
          ))}
          <View style={{ flex: 1 }} />
          <Chip label="Follow" icon="my-location" selected={follow} onPress={() => setFollow((v) => !v)} />
        </View>
        <View style={st.controls}>
          <Chip label="Speed colours" icon="palette" selected={bySpeed} onPress={() => setBySpeed((v) => !v)} />
          {bySpeed ? ['Slow', 'Middle', 'Fast'].map((label, i) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 16, height: 5, borderRadius: 3, backgroundColor: SPEED_COLORS[i] }} />
                <T v="bodySm" tone="muted">
                  {label}
                </T>
              </View>
            )) : null}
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
  cells: { flexDirection: 'row', gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cursor: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#FFFFFF', elevation: 4 },
});
