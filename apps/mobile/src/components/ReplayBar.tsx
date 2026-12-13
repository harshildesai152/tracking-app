import { lineLength, type LatLng } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFormat } from '../lib/format';
import { useApp } from '../state/app';
import { Chip, IconButton, T } from './ui';

export interface ReplayPart {
  points: readonly LatLng[];
  color: string;
  name: string;
}

const SPEEDS = [1, 2, 4] as const;
const TICK = 50;

/**
 * Plays a joined route back part by part: a marker runs along each part in its own colour.
 * Returns where the marker is, so the screen can draw it, and the controls to show.
 */
export function useReplay(parts: readonly ReplayPart[], seconds = 24) {
  // Points along the whole line, with the part each belongs to and the distance travelled.
  const track = useMemo(() => {
    const pts: Array<{ at: LatLng; part: number; d: number }> = [];
    let d = 0;
    parts.forEach((p, k) => {
      p.points.forEach((at) => {
        const prev = pts[pts.length - 1];
        if (prev) d += lineLength([prev.at, at]);
        pts.push({ at, part: k, d });
      });
    });
    return pts;
  }, [parts]);
  const [pos, setPos] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const n = track.length;
  const ref = useRef(0);

  useEffect(() => {
    setPos(null);
    setPlaying(false);
  }, [n]);

  useEffect(() => {
    if (!playing || n < 2) return;
    const step = ((n - 1) / ((seconds * 1000) / TICK)) * speed;
    const t = setInterval(() => {
      const next = Math.min(n - 1, ref.current + step);
      ref.current = next;
      setPos(next);
      if (next >= n - 1) setPlaying(false);
    }, TICK);
    return () => clearInterval(t);
  }, [playing, n, speed, seconds]);

  const index = pos == null ? null : Math.floor(pos);
  const here = index == null ? null : track[index] ?? null;
  const play = () => {
    if (n < 2) return;
    if (pos == null || pos >= n - 1) {
      ref.current = 0;
      setPos(0);
    } else ref.current = pos;
    setPlaying(true);
  };
  const seek = (fraction: number) => {
    const p = Math.max(0, Math.min(n - 1, fraction * (n - 1)));
    ref.current = p;
    setPos(p);
  };
  const stop = () => {
    setPlaying(false);
    setPos(null);
  };
  return {
    here,
    color: here ? parts[here.part]?.color ?? '#000' : '#000',
    part: here?.part ?? null,
    playing,
    total: track[n - 1]?.d ?? 0,
    fraction: pos == null || n < 2 ? 0 : pos / (n - 1),
    speed,
    play,
    pause: () => setPlaying(false),
    stop,
    seek,
    cycleSpeed: () => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length]!),
    canPlay: n >= 2,
  };
}

export type Replay = ReturnType<typeof useReplay>;

/** Play, pause, a bar to drag through, the speed and which part is playing. */
export function ReplayBar({ replay, parts }: { replay: Replay; parts: readonly ReplayPart[] }) {
  const { colors: c } = useApp();
  const f = useFormat();
  const [width, setWidth] = useState(1);
  if (!replay.canPlay) return null;
  const p = replay.part != null ? parts[replay.part] : null;
  return (
    <View style={[st.box, { backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <IconButton icon={replay.playing ? 'pause' : 'play-arrow'} label={replay.playing ? 'Pause the replay' : 'Play the timeline'} filled onPress={replay.playing ? replay.pause : replay.play} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="titleMd" numberOfLines={1}>
            {p ? `Part ${replay.part! + 1} of ${parts.length}: ${p.name}` : `Play the timeline (${parts.length} part${parts.length === 1 ? '' : 's'})`}
          </T>
          <T v="bodySm" tone="muted" numberOfLines={1}>
            {replay.here ? `${f.distance(replay.here.d)} of ${f.distance(replay.total)}` : f.distance(replay.total)}
          </T>
        </View>
        <Chip label={`${replay.speed}x`} onPress={replay.cycleSpeed} />
        {replay.here ? <IconButton icon="stop" label="Stop the replay" onPress={replay.stop} /> : null}
      </View>
      <Pressable
        onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        onPress={(e) => replay.seek(e.nativeEvent.locationX / width)}
        accessibilityRole="adjustable"
        accessibilityLabel="Replay position"
        style={st.track}
      >
        <View style={[st.rail, { backgroundColor: c.surfaceContainerHighest }]}>
          {parts.length > 1
            ? parts.map((part, i) => <View key={i} style={{ flex: Math.max(1, part.points.length), backgroundColor: part.color, opacity: 0.35 }} />)
            : null}
        </View>
        <View style={[st.fill, { width: `${replay.fraction * 100}%`, backgroundColor: replay.here ? replay.color : c.primary }]} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  box: { gap: spacing.sm, padding: spacing.sm, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth },
  track: { height: 22, justifyContent: 'center' },
  rail: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3 },
});
