import { smoothElevations, type ElevationSource } from './elevation';
import { haversine } from './geo';
import type { LatLng, TrackPoint } from './types';

/**
 * Bump when the way activity statistics are computed changes, so saved activities are
 * recomputed from their stored points the next time they are opened.
 */
export const STATS_VERSION = 4;

/** One point of an activity, with everything the charts and the map cursor need. */
export interface ActivitySample extends LatLng {
  /** Index of the segment (a new segment starts after each pause). */
  segment: number;
  /** Timer time in ms from the start, not counting pauses. */
  t: number;
  /** Distance in metres from the start, not counting the gap across a pause. */
  d: number;
  /** Cleaned elevation in metres. */
  ele?: number;
  /** Speed in m/s, averaged over a short window so GPS jitter does not show. */
  speed?: number;
  /** Gradient in percent over about 100 m around the point. */
  grade?: number;
  /** Clock time of the fix, ms since the epoch. */
  time?: number;
}

export interface SeriesOptions {
  elevationSource?: ElevationSource;
  /** Window for the speed average, in ms. */
  speedWindow?: number;
  /** Distance over which the gradient is measured, in metres. */
  gradeWindow?: number;
}

/**
 * Turns the recorded segments into one series along the whole activity.
 * Time is timer time: pauses are left out, short stops are kept (they show as slow).
 */
export function activitySeries(segments: readonly (readonly TrackPoint[])[], options: SeriesOptions = {}): ActivitySample[] {
  const speedWindow = options.speedWindow ?? 30_000;
  const gradeWindow = options.gradeWindow ?? 100;
  const out: ActivitySample[] = [];
  let t = 0;
  let d = 0;
  segments.forEach((seg, si) => {
    if (!seg.length) return;
    const eles = smoothElevations(seg, options.elevationSource ?? 'file');
    const start = out.length;
    seg.forEach((p, i) => {
      if (i > 0) {
        const a = seg[i - 1]!;
        d += haversine(a, p);
        if (a.time !== undefined && p.time !== undefined && p.time > a.time) t += p.time - a.time;
      }
      const s: ActivitySample = { lat: p.lat, lon: p.lon, segment: si, t, d };
      const e = eles[i];
      if (e !== undefined) s.ele = e;
      if (p.time !== undefined) s.time = p.time;
      out.push(s);
    });
    // Speed: distance over time across a window centred on each point, inside this segment.
    const half = speedWindow / 2;
    let lo = start;
    let hi = start;
    for (let k = start; k < out.length; k++) {
      const c = out[k]!;
      while (out[lo]!.t < c.t - half) lo++;
      while (hi + 1 < out.length && out[hi + 1]!.t <= c.t + half) hi++;
      const dt = out[hi]!.t - out[lo]!.t;
      if (dt > 0) c.speed = (out[hi]!.d - out[lo]!.d) / (dt / 1000);
    }
    // Gradient: elevation change across a window of distance.
    const gh = gradeWindow / 2;
    lo = start;
    hi = start;
    for (let k = start; k < out.length; k++) {
      const c = out[k]!;
      while (out[lo]!.d < c.d - gh) lo++;
      while (hi + 1 < out.length && out[hi + 1]!.d <= c.d + gh) hi++;
      const a = out[lo]!;
      const b = out[hi]!;
      const run = b.d - a.d;
      if (run >= gradeWindow / 4 && a.ele !== undefined && b.ele !== undefined) c.grade = ((b.ele - a.ele) / run) * 100;
    }
  });
  return out;
}

/**
 * Climb so far at every sample, with the same hysteresis as the activity total, so the
 * map cursor can show "climbed 120 m up to here".
 */
export function cumulativeClimb(series: readonly ActivitySample[], threshold: number): number[] {
  const out: number[] = [];
  let gain = 0;
  let ref: number | undefined;
  let trend = 0;
  let seg = -1;
  for (const s of series) {
    if (s.segment !== seg) {
      seg = s.segment;
      ref = undefined;
      trend = 0;
    }
    const e = s.ele;
    if (e !== undefined) {
      if (ref === undefined) ref = e;
      else if (trend === 1) {
        if (e > ref) {
          gain += e - ref;
          ref = e;
        } else if (ref - e >= threshold) {
          ref = e;
          trend = -1;
        }
      } else if (trend === -1) {
        if (e < ref) ref = e;
        else if (e - ref >= threshold) {
          gain += e - ref;
          ref = e;
          trend = 1;
        }
      } else if (e - ref >= threshold) {
        gain += e - ref;
        ref = e;
        trend = 1;
      } else if (ref - e >= threshold) {
        ref = e;
        trend = -1;
      }
    }
    out.push(gain);
  }
  return out;
}

export interface Split {
  /** 1-based split number. */
  index: number;
  /** Metres covered in this split; the last one is usually shorter. */
  distance: number;
  /** Timer time in ms spent in this split, stops included. */
  elapsed: number;
  /** Time in ms spent moving in this split. */
  movingTime: number;
  /** Metres per second over moving time. */
  averageSpeed: number;
  /** Net elevation change across the split, in metres. Null without elevation. */
  elevationChange: number | null;
}

/**
 * Splits every `length` metres (1 km or 1 mile), with moving pace and net elevation change,
 * like the splits table in running apps. Split edges are interpolated between fixes.
 */
export function computeSplits(
  segments: readonly (readonly TrackPoint[])[],
  options: { length?: number; movingSpeedThreshold?: number; elevationSource?: ElevationSource; minLastSplit?: number } = {},
): Split[] {
  const length = options.length ?? 1000;
  const threshold = options.movingSpeedThreshold ?? 0.5;
  const series = activitySeries(segments, { elevationSource: options.elevationSource });
  const out: Split[] = [];
  let cur = { distance: 0, elapsed: 0, moving: 0, startEle: undefined as number | undefined, endEle: undefined as number | undefined };
  const close = () => {
    out.push({
      index: out.length + 1,
      distance: cur.distance,
      elapsed: cur.elapsed,
      movingTime: cur.moving,
      averageSpeed: cur.moving > 0 ? cur.distance / (cur.moving / 1000) : 0,
      elevationChange: cur.startEle !== undefined && cur.endEle !== undefined ? cur.endEle - cur.startEle : null,
    });
  };
  for (let i = 1; i < series.length; i++) {
    const a = series[i - 1]!;
    const b = series[i]!;
    if (cur.startEle === undefined && a.ele !== undefined) cur.startEle = a.ele;
    if (a.segment !== b.segment) continue;
    let dd = b.d - a.d;
    let dt = b.t - a.t;
    const moving = dt > 0 && dd / (dt / 1000) >= threshold;
    let from = 0;
    while (cur.distance + dd >= length && dd > 0) {
      // Part of this interval finishes the split.
      const need = length - cur.distance;
      const f = need / dd;
      const pt = dt * f;
      cur.distance = length;
      cur.elapsed += pt;
      if (moving) cur.moving += pt;
      const total = b.d - a.d;
      const along = from + need;
      if (a.ele !== undefined && b.ele !== undefined && total > 0) cur.endEle = a.ele + ((b.ele - a.ele) * along) / total;
      close();
      cur = { distance: 0, elapsed: 0, moving: 0, startEle: cur.endEle, endEle: undefined };
      from = along;
      dd -= need;
      dt -= pt;
    }
    cur.distance += dd;
    cur.elapsed += dt;
    if (moving) cur.moving += dt;
    if (b.ele !== undefined) cur.endEle = b.ele;
  }
  if (cur.distance >= (options.minLastSplit ?? 50)) close();
  return out;
}

/**
 * How many 1 km (or 1 mile) splits to put in one row of the splits table, so a long trip
 * stays short: one per row up to 20, then 5, then 10.
 */
export function splitGroupSize(count: number): number {
  if (count <= 20) return 1;
  if (count <= 60) return 5;
  return 10;
}

/**
 * Joins every `size` splits into one row: distances and times add up, speed is over the
 * joined moving time, and elevation change is the net change across the row.
 */
export function groupSplits(splits: readonly Split[], size: number): Split[] {
  if (size <= 1) return [...splits];
  const out: Split[] = [];
  for (let i = 0; i < splits.length; i += size) {
    const part = splits.slice(i, i + size);
    const distance = part.reduce((m, s) => m + s.distance, 0);
    const elapsed = part.reduce((m, s) => m + s.elapsed, 0);
    const movingTime = part.reduce((m, s) => m + s.movingTime, 0);
    const eles = part.map((s) => s.elevationChange).filter((e): e is number => e !== null);
    out.push({
      index: out.length + 1,
      distance,
      elapsed,
      movingTime,
      averageSpeed: movingTime > 0 ? distance / (movingTime / 1000) : 0,
      elevationChange: eles.length ? eles.reduce((m, e) => m + e, 0) : null,
    });
  }
  return out;
}

export interface BestEffort {
  /** Target distance in metres. */
  distance: number;
  /** Fastest timer time in ms to cover it. */
  time: number;
  /** Sample indices where the fastest stretch starts and ends. */
  startIndex: number;
  endIndex: number;
}

/** Common race distances for best efforts on foot, in metres. */
export const RUN_EFFORTS = [400, 1000, 1609.344, 5000, 10000, 21097.5, 42195];
/** Distances for best efforts by bike, in metres. */
export const RIDE_EFFORTS = [5000, 10000, 20000, 40000, 100000];

/**
 * Fastest time over each distance inside the activity (timer time, so pauses do not count
 * but stops do), found with a sliding window over the series.
 */
export function bestEfforts(series: readonly ActivitySample[], distances: readonly number[]): BestEffort[] {
  const total = series.length ? series[series.length - 1]!.d : 0;
  const out: BestEffort[] = [];
  for (const target of distances) {
    if (target > total) continue;
    let best: BestEffort | null = null;
    let j = 0;
    for (let i = 1; i < series.length; i++) {
      const end = series[i]!;
      // Move the start forward while the stretch is still at least the target long.
      while (j + 1 < i && end.d - series[j + 1]!.d >= target) j++;
      const s = series[j]!;
      if (end.d - s.d < target) continue;
      // Interpolate the exact start point inside the interval j..j+1.
      const n = series[j + 1]!;
      const over = end.d - s.d - target;
      const span = n.d - s.d;
      const startT = span > 0 ? s.t + ((n.t - s.t) * over) / span : s.t;
      const time = end.t - startT;
      if (time > 0 && (!best || time < best.time)) best = { distance: target, time, startIndex: j, endIndex: i };
    }
    if (best) out.push(best);
  }
  return out;
}

/** The sample nearest to a distance (metres) or a timer time (ms), by binary search. */
export function sampleAt(series: readonly ActivitySample[], value: number, by: 'd' | 't'): number {
  if (!series.length) return -1;
  let lo = 0;
  let hi = series.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid]![by] < value) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(series[lo - 1]![by] - value) <= Math.abs(series[lo]![by] - value)) return lo - 1;
  return lo;
}

/** Keeps at most `max` samples, evenly by index, always keeping the first and last. For drawing. */
export function thinSamples<T>(items: readonly T[], max: number): Array<{ item: T; index: number }> {
  if (items.length <= max) return items.map((item, index) => ({ item, index }));
  const out: Array<{ item: T; index: number }> = [];
  const step = (items.length - 1) / (max - 1);
  for (let k = 0; k < max; k++) {
    const index = Math.round(k * step);
    out.push({ item: items[index]!, index });
  }
  return out;
}
