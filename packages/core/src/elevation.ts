import { cumulativeDistances } from './geo';
import type { TrackPoint } from './types';

export interface ProfilePoint {
  /** Distance from the start in metres. */
  distance: number;
  ele: number;
  /** Index of the source point, for linking the chart to the map. */
  index: number;
}

export interface ElevationSummary {
  gain: number;
  loss: number;
  max: number | null;
  min: number | null;
  /** Metres of route climbing faster than the grade threshold. */
  uphillDistance: number;
  /** Metres of route descending faster than the grade threshold. */
  downhillDistance: number;
}

/** Profile points for every input point that has an elevation. */
export function elevationProfile(points: readonly TrackPoint[]): ProfilePoint[] {
  const cum = cumulativeDistances(points);
  const out: ProfilePoint[] = [];
  points.forEach((p, i) => {
    if (p.ele !== undefined && Number.isFinite(p.ele)) out.push({ distance: cum[i] as number, ele: p.ele, index: i });
  });
  return out;
}

/**
 * Total climb and descent with a hysteresis threshold, so GPS and DEM noise does not
 * inflate the totals. The direction only changes once the elevation has moved `threshold`
 * metres away from the last turning point; after that every metre in the same direction
 * counts. So a 40 m climb counts as 40 m, not "40 m minus whatever was left under the threshold".
 */
export function gainLoss(elevations: readonly number[], threshold = 3): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let ref: number | undefined;
  // 1 while climbing, -1 while descending, 0 until the first move beyond the threshold.
  let trend = 0;
  for (const e of elevations) {
    if (!Number.isFinite(e)) continue;
    if (ref === undefined) {
      ref = e;
      continue;
    }
    if (trend === 1) {
      if (e > ref) {
        gain += e - ref;
        ref = e;
      } else if (ref - e >= threshold) {
        loss += ref - e;
        ref = e;
        trend = -1;
      }
    } else if (trend === -1) {
      if (e < ref) {
        loss += ref - e;
        ref = e;
      } else if (e - ref >= threshold) {
        gain += e - ref;
        ref = e;
        trend = 1;
      }
    } else if (e - ref >= threshold) {
      gain += e - ref;
      ref = e;
      trend = 1;
    } else if (ref - e >= threshold) {
      loss += ref - e;
      ref = e;
      trend = -1;
    }
  }
  return { gain, loss };
}

/**
 * Where the elevations of a track came from. It decides how much smoothing and which
 * climb threshold are used, following the published Strava rules: a climb counts after
 * 10 m for GPS altitude and 2 m for barometric altitude.
 * - gps: the phone's GPS altitude, which wanders by several metres.
 * - barometric: a pressure altimeter.
 * - map: looked up from an elevation model (smooth, but coarse).
 * - file: from an imported file of unknown origin.
 */
export type ElevationSource = 'gps' | 'barometric' | 'map' | 'file';

export const ELEVATION_RULES: Record<ElevationSource, { threshold: number; median: number; averageSeconds: number }> = {
  gps: { threshold: 10, median: 5, averageSeconds: 30 },
  barometric: { threshold: 2, median: 3, averageSeconds: 0 },
  map: { threshold: 5, median: 0, averageSeconds: 0 },
  file: { threshold: 5, median: 5, averageSeconds: 0 },
};

/**
 * Cleaned elevations for one segment, one entry per point (undefined where a point has none).
 * A short median removes single spikes, then a moving average over `averageSeconds` removes
 * the slow wander of GPS altitude.
 */
export function smoothElevations(points: readonly TrackPoint[], source: ElevationSource = 'file'): Array<number | undefined> {
  const rules = ELEVATION_RULES[source];
  const idx: number[] = [];
  points.forEach((p, i) => {
    if (p.ele !== undefined && Number.isFinite(p.ele)) idx.push(i);
  });
  const out: Array<number | undefined> = points.map(() => undefined);
  if (!idx.length) return out;
  let vals = idx.map((i) => points[i]!.ele as number);
  if (rules.median > 1) vals = medianSmooth(vals, rules.median);
  if (rules.averageSeconds > 0 && idx.every((i) => points[i]!.time !== undefined)) {
    const half = (rules.averageSeconds * 1000) / 2;
    const times = idx.map((i) => points[i]!.time as number);
    const prefix = [0];
    for (const v of vals) prefix.push(prefix[prefix.length - 1]! + v);
    const avg: number[] = [];
    let lo = 0;
    let hi = 0;
    for (let k = 0; k < vals.length; k++) {
      const t = times[k]!;
      while (times[lo]! < t - half) lo++;
      while (hi < vals.length && times[hi]! <= t + half) hi++;
      avg.push((prefix[hi]! - prefix[lo]!) / (hi - lo));
    }
    vals = avg;
  }
  idx.forEach((i, k) => {
    out[i] = vals[k];
  });
  return out;
}

/** Moving-window median, used to clean noisy barometric or GPS altitude before totals. */
export function medianSmooth(values: readonly number[], window = 5): number[] {
  const half = Math.floor(window / 2);
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - half), i + half + 1).filter(Number.isFinite);
    slice.sort((a, b) => a - b);
    return slice.length ? (slice[Math.floor(slice.length / 2)] as number) : (values[i] as number);
  });
}

export function summarizeElevation(
  points: readonly TrackPoint[],
  options: { threshold?: number; gradeThreshold?: number } = {},
): ElevationSummary {
  const threshold = options.threshold ?? 3;
  const gradeThreshold = options.gradeThreshold ?? 0.02;
  const profile = elevationProfile(points);
  const eles = profile.map((p) => p.ele);
  const { gain, loss } = gainLoss(eles, threshold);
  let uphillDistance = 0;
  let downhillDistance = 0;
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1] as ProfilePoint;
    const b = profile[i] as ProfilePoint;
    const run = b.distance - a.distance;
    if (run <= 0) continue;
    const grade = (b.ele - a.ele) / run;
    if (grade >= gradeThreshold) uphillDistance += run;
    else if (grade <= -gradeThreshold) downhillDistance += run;
  }
  return {
    gain,
    loss,
    max: eles.length ? eles.reduce((m, e) => (e > m ? e : m), -Infinity) : null,
    min: eles.length ? eles.reduce((m, e) => (e < m ? e : m), Infinity) : null,
    uphillDistance,
    downhillDistance,
  };
}

/** Decodes a Terrarium-encoded elevation pixel (AWS Terrain Tiles) into metres. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}
