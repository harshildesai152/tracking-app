import { haversine, splitAtGaps, type LatLng, type TrackPoint } from '@tracking/core';
import type { MapLine } from '../components/TrailMap';

/**
 * Map lines for a recorded track: solid where the phone had GPS, dashed straight connectors
 * where it lost the signal for a while (a tunnel, a flyover, an app paused by the phone),
 * so a missing stretch no longer looks like a road that was ridden.
 */
export function trackLines(
  segments: readonly (readonly TrackPoint[])[],
  color: string,
  options: { id?: string; width?: number; arrows?: boolean; opacity?: number } = {},
): MapLine[] {
  const id = options.id ?? 's';
  const width = options.width ?? 5;
  const out: MapLine[] = [];
  segments.forEach((seg, i) => {
    const { parts, gaps } = splitAtGaps(seg);
    parts.forEach((p, k) => out.push({ id: `${id}${i}-${k}`, points: p, color, width, arrows: options.arrows, opacity: options.opacity }));
    gaps.forEach((g, k) => {
      const pts: LatLng[] = [g.from, g.to];
      out.push({ id: `${id}${i}-gap${k}`, points: pts, color, width: Math.max(2, width - 2), dashed: true, opacity: options.opacity });
    });
  });
  return out;
}

/** Colours for slow, middling and fast stretches, as on most ride trackers. */
export const SPEED_COLORS = ['#2E7D32', '#F9A825', '#D32F2F'] as const;

/**
 * The track drawn in three colours by speed: green for the slowest third of your top speed,
 * yellow for the middle and red for the fastest. Each stretch is its own line.
 */
export function speedLines(segments: readonly (readonly TrackPoint[])[], width = 5): MapLine[] {
  const speedAt = (a: TrackPoint, b: TrackPoint) => {
    if (a.speed !== undefined && b.speed !== undefined) return (a.speed + b.speed) / 2;
    const dt = a.time !== undefined && b.time !== undefined ? (b.time - a.time) / 1000 : 0;
    return dt > 0 ? haversine(a, b) / dt : 0;
  };
  const speeds = segments.flatMap((s) => s.slice(1).map((p, i) => speedAt(s[i]!, p)));
  const top = [...speeds].sort((x, y) => x - y)[Math.floor(speeds.length * 0.98)] ?? 0;
  if (top <= 0) return [];
  const band = (v: number) => (v < top / 3 ? 0 : v < (top * 2) / 3 ? 1 : 2);
  const out: MapLine[] = [];
  segments.forEach((seg, i) => {
    let run: TrackPoint[] = [];
    let current = -1;
    for (let k = 1; k < seg.length; k++) {
      const b = band(speedAt(seg[k - 1]!, seg[k]!));
      if (b !== current && run.length > 1) {
        out.push({ id: `sp${i}-${out.length}`, points: run, color: SPEED_COLORS[current]!, width });
        run = [seg[k - 1]!];
      } else if (b !== current) run = [seg[k - 1]!];
      current = b;
      run.push(seg[k]!);
    }
    if (run.length > 1 && current >= 0) out.push({ id: `sp${i}-${out.length}`, points: run, color: SPEED_COLORS[current]!, width });
  });
  return out;
}
