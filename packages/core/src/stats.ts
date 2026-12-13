import { ELEVATION_RULES, gainLoss, smoothElevations, type ElevationSource } from './elevation';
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
          // Over a short step the phone's own speed is the better measure (it does not wander
          // like positions do); over a long gap only the average across it can tell.
          const v = b.speed !== undefined && b.speed >= 0 && dt <= 10_000 ? Math.max(b.speed, d / (dt / 1000) * 0.5) : d / (dt / 1000);
          if (v >= movingThreshold && dt <= maxGap) movingTime += dt;
        }
      }
    }
    const segMax = windowedMaxSpeed(removeSpikes(seg), options.maxSpeedWindow ?? 15_000);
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
  // Vehicles: keep a fix every 5 m while moving, so turns and curves keep their shape, and allow
  // a wider accuracy radius, because between buildings the phone often reports 30 to 50 m.
  if (sport === 'car' || sport === 'two-wheeler') return { minDistance: 5, maxSpeed: 85, stationarySpeed: 1, maxAccuracy: 50 };
  return {};
}

/** Below this speed (m/s) a stretch of the track counts as stopped. Vehicles creep in traffic, so theirs is higher. */
export function movingThresholdFor(sport: Sport): number {
  return sport === 'car' || sport === 'two-wheeler' ? 1.5 : 0.5;
}

/**
 * Decides whether a new GPS fix should be stored, given the last stored fix.
 * Used live while recording, so it only looks at one previous point.
 *
 * Standing still, GPS positions wander by about their accuracy radius (much more indoors).
 * A fix is only kept when it is further from the last kept fix than that uncertainty,
 * and further still when the phone itself reports that it is not moving.
 */
export function acceptFix(prev: TrackPoint | undefined, next: TrackPoint, options: FixFilterOptions = {}): boolean {
  const maxAccuracy = options.maxAccuracy ?? 35;
  const minDistance = options.minDistance ?? 4;
  const maxSpeed = options.maxSpeed ?? 70;
  const stationarySpeed = options.stationarySpeed ?? 0.5;
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lon)) return false;
  if (next.accuracy !== undefined && next.accuracy > maxAccuracy) return false;
  if (!prev) return true;
  const d = haversine(prev, next);
  const acc = next.accuracy ?? prev.accuracy ?? 0;
  const prevAcc = prev.accuracy ?? acc;
  const uncertainty = Math.max(minDistance, (acc + prevAcc) / 2);
  if (prev.time !== undefined && next.time !== undefined) {
    const dt = (next.time - prev.time) / 1000;
    if (dt <= 0) return false;
    if (d / dt > maxSpeed) return false;
  }
  // While the phone reports a clear moving speed (from the Doppler shift, which does not wander
  // like positions do), every small step is real. Keeping them keeps the shape of turns and curves,
  // which waiting for a move larger than the accuracy radius would cut off.
  const movingSpeed = Math.max(1, stationarySpeed * 1.5);
  if (next.speed !== undefined && next.speed >= movingSpeed) return d >= minDistance;
  if (d < uncertainty) return false;
  // The phone's own speed comes from the Doppler shift and is reliable when it says "not moving".
  if (next.speed !== undefined && next.speed >= 0 && next.speed < stationarySpeed && d < uncertainty * 2.5) return false;
  return true;
}
