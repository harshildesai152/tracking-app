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
 * inflate the totals. A change only counts once it exceeds `threshold` metres from the
 * last turning point.
 */
export function gainLoss(elevations: readonly number[], threshold = 3): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let ref: number | undefined;
  for (const e of elevations) {
    if (!Number.isFinite(e)) continue;
    if (ref === undefined) {
      ref = e;
      continue;
    }
    const diff = e - ref;
    if (diff >= threshold) {
      gain += diff;
      ref = e;
    } else if (diff <= -threshold) {
      loss -= diff;
      ref = e;
    }
  }
  return { gain, loss };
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
    max: eles.length ? Math.max(...eles) : null,
    min: eles.length ? Math.min(...eles) : null,
    uphillDistance,
    downhillDistance,
  };
}

/** Decodes a Terrarium-encoded elevation pixel (AWS Terrain Tiles) into metres. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}
