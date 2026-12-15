import { ELEVATION_RULES, gainLoss, smoothElevations, type ElevationSource } from './elevation';
import { isRealMove } from './clean';
import { haversine } from './geo';
import type { Sport, TrackPoint } from './types';

export interface TrackStats {
  /** Metres. */
  distance: number;
  /** Milliseconds from the first to the last point, including pauses inside segments. */
  duration: number;
  /** Milliseconds spent moving. */
  movingTime: number;
  /** Metres per second over moving time. */
  averageSpeed: number;
  /** Metres per second, smoothed so single GPS jumps do not count. */
  maxSpeed: number;
  elevationGain: number;
  elevationLoss: number;
  maxElevation: number | null;
  minElevation: number | null;
  startTime: number | null;
  endTime: number | null;
  pointCount: number;
}

export interface StatsOptions {
  /** Below this speed (m/s) the user is treated as stopped. */
  movingSpeedThreshold?: number;
  /** Gaps longer than this (ms) inside a segment are not counted as moving time. */
  maxMovingGap?: number;
  /** Where the elevations came from; sets smoothing and the climb threshold. Defaults to 'file'. */
  elevationSource?: ElevationSource;
  /** Elevation hysteresis threshold in metres, overriding the one for the source. */
  elevationThreshold?: number;
  /** Max speed is measured over at least this many milliseconds and two fixes. */
  maxSpeedWindow?: number;
}

/**
 * Drops single fixes that jump away and straight back (classic GPS multipath spikes).
 * Only used for max speed; distance keeps every stored fix.
 */
export function removeSpikes(seg: readonly TrackPoint[]): TrackPoint[] {
  if (seg.length < 3) return seg.slice();
  const out: TrackPoint[] = [seg[0] as TrackPoint];
  for (let i = 1; i < seg.length - 1; i++) {
    const a = out[out.length - 1] as TrackPoint;
    const b = seg[i] as TrackPoint;
    const c = seg[i + 1] as TrackPoint;
    const detour = haversine(a, b) + haversine(b, c);
    if (detour > haversine(a, c) * 2 + 20) continue;
    out.push(b);
  }
  out.push(seg[seg.length - 1] as TrackPoint);
  return out;
}

/**
 * Highest speed measured as straight-line distance over a window of at least `window` ms
 * spanning two or more fix intervals. A single bad fix jumps out and back, so it cancels.
 */
export function windowedMaxSpeed(seg: readonly TrackPoint[], window = 15_000): number {
  let max = 0;
  let j = 0;
  for (let i = 0; i < seg.length; i++) {
    const a = seg[i] as TrackPoint;
    if (a.time === undefined) continue;
    if (j < i + 2) j = i + 2;
    while (j < seg.length && ((seg[j] as TrackPoint).time ?? Infinity) - a.time < window) j++;
    if (j >= seg.length) break;
    const b = seg[j] as TrackPoint;
    if (b.time === undefined) continue;
    const dt = (b.time - a.time) / 1000;
    if (dt > 0) max = Math.max(max, haversine(a, b) / dt);
  }
  return max;
}

/**
 * Highest speed from the phone's own (Doppler) speeds, after a 5-fix median so one odd
 * reading does not count, and never more than 1.5 times the speed the positions show.
 * Undefined when most fixes have no speed, as in imported files.
 */
export function deviceMaxSpeed(seg: readonly TrackPoint[]): number | undefined {
  const speeds = seg.map((p) => p.speed);
  const known = speeds.filter((v): v is number => v !== undefined && Number.isFinite(v));
  if (seg.length < 5 || known.length < seg.length * 0.6) return undefined;
  let max = 0;
  for (let i = 2; i < speeds.length - 2; i++) {
    const w = speeds.slice(i - 2, i + 3).filter((v): v is number => v !== undefined && Number.isFinite(v));
    if (w.length < 3) continue;
    w.sort((x, y) => x - y);
    const m = w[Math.floor(w.length / 2)] as number;
    if (m > max) max = m;
  }
  const positional = windowedMaxSpeed(removeSpikes(seg), 10_000);
  return positional > 0 ? Math.min(max, positional * 1.5) : max;
}

/**
 * Statistics for a recording made of segments (each pause starts a new segment).
 * Distance between segments is not counted.
 */
export function computeTrackStats(segments: readonly (readonly TrackPoint[])[], options: StatsOptions = {}): TrackStats {
  const movingThreshold = options.movingSpeedThreshold ?? 0.5;
  // A gap counts as moving only when the average speed across it is a moving speed, so a long
  // stop is never counted, but a GPS dropout in a tunnel while driving on still is.
  const maxGap = options.maxMovingGap ?? 3_600_000;
  const source = options.elevationSource ?? 'file';
  const threshold = options.elevationThreshold ?? ELEVATION_RULES[source].threshold;
  let distance = 0;
  let movingTime = 0;
  let maxSpeed = 0;
  let gain = 0;
  let loss = 0;
  let maxEle: number | null = null;
  let minEle: number | null = null;
  let startTime: number | null = null;
  let endTime: number | null = null;
  let pointCount = 0;

  for (const seg of segments) {
    pointCount += seg.length;
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1] as TrackPoint;
      const b = seg[i] as TrackPoint;
      const d = haversine(a, b);
      distance += d;
      if (a.time !== undefined && b.time !== undefined) {
        const dt = b.time - a.time;
        if (dt > 0) {
          // Over short steps the phone's Doppler speed is more exact than distance over time;
          // across a long step (a GPS gap) only the average speed is known.
          const v = dt <= 10_000 && a.speed !== undefined && b.speed !== undefined ? (a.speed + b.speed) / 2 : d / (dt / 1000);
          if (v >= movingThreshold && dt <= maxGap) movingTime += dt;
        }
      }
    }
    const segMax = deviceMaxSpeed(seg) ?? windowedMaxSpeed(removeSpikes(seg), options.maxSpeedWindow ?? 15_000);
    if (segMax > maxSpeed) maxSpeed = segMax;

    const eles = smoothElevations(seg, source).filter((e): e is number => e !== undefined && Number.isFinite(e));
    if (eles.length) {
      const gl = gainLoss(eles, threshold);
      gain += gl.gain;
      loss += gl.loss;
      let sMax = -Infinity;
      let sMin = Infinity;
      for (const e of eles) {
        if (e > sMax) sMax = e;
        if (e < sMin) sMin = e;
      }
      maxEle = maxEle === null ? sMax : Math.max(maxEle, sMax);
      minEle = minEle === null ? sMin : Math.min(minEle, sMin);
    }
    for (const p of seg) {
      if (p.time === undefined) continue;
      if (startTime === null || p.time < startTime) startTime = p.time;
      if (endTime === null || p.time > endTime) endTime = p.time;
    }
  }

  const duration = startTime !== null && endTime !== null ? endTime - startTime : 0;
  return {
    distance,
    duration,
    movingTime,
    averageSpeed: movingTime > 0 ? distance / (movingTime / 1000) : 0,
    maxSpeed,
    elevationGain: gain,
    elevationLoss: loss,
    maxElevation: maxEle,
    minElevation: minEle,
    startTime,
    endTime,
    pointCount,
  };
}

export interface FixFilterOptions {
  /** Discard fixes whose accuracy radius is worse than this many metres. */
  maxAccuracy?: number;
  /** Smallest move (metres) from the last kept fix that is stored, even with perfect accuracy. */
  minDistance?: number;
  /** Discard fixes implying a speed above this (m/s), which are GPS jumps. */
  maxSpeed?: number;
  /** Device-reported speed (m/s) below which the user is treated as standing still. */
  stationarySpeed?: number;
}

/** Filter settings that suit how fast each kind of activity moves. */
export function fixFilterFor(sport: Sport): FixFilterOptions {
  // Vehicles: GPS is often 35 to 50 m rough between buildings and under flyovers, and the
  // Doppler speed makes the rough fixes safe to use; small steps keep turns in lanes.
  if (sport === 'car' || sport === 'two-wheeler' || sport === 'transit') return { maxAccuracy: 50, minDistance: 3, maxSpeed: 85, stationarySpeed: 1 };
  return {};
}

/** Below this speed (m/s) a stretch of the track counts as stopped. Vehicles creep in traffic, so theirs is higher. */
export function movingThresholdFor(sport: Sport): number {
  return sport === 'car' || sport === 'two-wheeler' || sport === 'transit' ? 1.5 : 0.5;
}

/**
 * Decides whether a new GPS fix is a real move from the last kept fix.
 * The recorder stores every usable fix; this rule is applied when the line is cleaned
 * (see cleanSegment), and stays exported for callers that filter one fix at a time.
 *
 * Standing still, GPS positions wander by about their accuracy radius (much more indoors),
 * so a fix only counts once it is further away than that. Moving, the phone's own Doppler
 * speed is reliable, so a few metres are enough and curves keep their shape.
 */
export function acceptFix(prev: TrackPoint | undefined, next: TrackPoint, options: FixFilterOptions = {}): boolean {
  const maxAccuracy = options.maxAccuracy ?? 35;
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lon)) return false;
  if (next.accuracy !== undefined && next.accuracy > maxAccuracy) return false;
  if (!prev) return true;
  return isRealMove(prev, next, options);
}
