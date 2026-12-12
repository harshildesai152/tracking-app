import { haversine } from './geo';
import type { TrackPoint } from './types';

/** A place where the recording stood still for a while. Times are clock times in ms. */
export interface DetectedStop {
  lat: number;
  lon: number;
  arrivedAt: number;
  leftAt: number;
}

export interface StopOptions {
  /** Points within this many metres of where the stay began count as the same place. GPS wanders 10 to 30 m when standing still. */
  radius?: number;
  /** Shortest stay that counts as a stop. */
  minDuration?: number;
  /** Leave out a stay at the very start or end, which is just getting ready or finishing. */
  skipEnds?: boolean;
}

/**
 * Finds stops in a recorded track with stay-point detection (Li et al., 2008): starting from each
 * point, take every later point that stays within `radius`; if that stretch lasts at least
 * `minDuration`, it is a stop placed at the average position. A pause in the recording counts too,
 * because the gap between segments still has times on both sides. Points without a time are ignored.
 */
export function detectStops(segments: readonly (readonly TrackPoint[])[], options: StopOptions = {}): DetectedStop[] {
  const radius = options.radius ?? 40;
  const minDuration = options.minDuration ?? 3 * 60_000;
  const skipEnds = options.skipEnds ?? true;
  const pts = segments.flat().filter((p): p is TrackPoint & { time: number } => p.time !== undefined);
  const n = pts.length;
  const out: Array<DetectedStop & { first: number; last: number }> = [];
  let i = 0;
  while (i < n) {
    const anchor = pts[i]!;
    let j = i + 1;
    while (j < n && haversine(anchor, pts[j]!) <= radius) j++;
    const last = pts[j - 1]!;
    if (last.time - anchor.time >= minDuration) {
      let lat = 0;
      let lon = 0;
      for (let k = i; k < j; k++) {
        lat += pts[k]!.lat;
        lon += pts[k]!.lon;
      }
      const count = j - i;
      const stop = { lat: lat / count, lon: lon / count, arrivedAt: anchor.time, leftAt: last.time, first: i, last: j - 1 };
      // GPS can drift out of the circle for a moment in the middle of one stay; join the two halves.
      const prev = out[out.length - 1];
      if (prev && stop.arrivedAt - prev.leftAt < 2 * 60_000 && haversine(prev, stop) <= radius * 1.5) {
        const a = prev.leftAt - prev.arrivedAt;
        const b = stop.leftAt - stop.arrivedAt;
        prev.lat = (prev.lat * a + stop.lat * b) / (a + b || 1);
        prev.lon = (prev.lon * a + stop.lon * b) / (a + b || 1);
        prev.leftAt = stop.leftAt;
        prev.last = stop.last;
      } else {
        out.push(stop);
      }
      i = j;
    } else {
      i++;
    }
  }
  return out
    .filter((s) => !skipEnds || (s.first > 0 && s.last < n - 1))
    .map(({ lat, lon, arrivedAt, leftAt }) => ({ lat, lon, arrivedAt, leftAt }));
}

/** True when a saved stop and a detected one are the same visit: close together and overlapping in time (with a little slack). */
export function sameStop(a: { lat: number; lon: number; arrivedAt: number; leftAt?: number | null }, b: DetectedStop, radius = 80, slack = 5 * 60_000): boolean {
  if (haversine(a, b) > radius) return false;
  const aEnd = a.leftAt ?? a.arrivedAt;
  return a.arrivedAt <= b.leftAt + slack && aEnd >= b.arrivedAt - slack;
}
