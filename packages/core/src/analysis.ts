import { cumulativeDistances, haversine } from './geo';
import type { LatLng, TrackPoint } from './types';

export interface GradientBuckets {
  /** Metres of route climbing at 0 to 5 percent. */
  gentle: number;
  /** Metres of route climbing at 6 to 10 percent. */
  moderate: number;
  /** Metres of route climbing at 11 percent or more. */
  steep: number;
}

/** Resamples elevation every `step` metres along the line, skipping points without elevation. */
export function resampleElevation(points: readonly TrackPoint[], step = 50): Array<{ d: number; ele: number }> {
  const withEle = points.filter((p): p is TrackPoint & { ele: number } => typeof p.ele === 'number');
  if (withEle.length < 2) return [];
  const cum = cumulativeDistances(withEle);
  const total = cum[cum.length - 1] ?? 0;
  const out: Array<{ d: number; ele: number }> = [];
  let j = 0;
  for (let d = 0; d <= total; d += step) {
    while (j < cum.length - 2 && (cum[j + 1] ?? 0) < d) j++;
    const d0 = cum[j] ?? 0;
    const d1 = cum[j + 1] ?? d0;
    const e0 = withEle[j]?.ele ?? 0;
    const e1 = withEle[j + 1]?.ele ?? e0;
    const t = d1 > d0 ? (d - d0) / (d1 - d0) : 0;
    out.push({ d, ele: e0 + (e1 - e0) * t });
  }
  return out;
}

/** How much of the uphill distance falls in each gradient band, measured over 100 m windows. */
export function gradientBuckets(points: readonly TrackPoint[]): GradientBuckets {
  const s = resampleElevation(points, 100);
  const b: GradientBuckets = { gentle: 0, moderate: 0, steep: 0 };
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!;
    const c = s[i]!;
    const run = c.d - a.d;
    const grade = ((c.ele - a.ele) / run) * 100;
    if (grade <= 0) continue;
    if (grade < 5.5) b.gentle += run;
    else if (grade < 10.5) b.moderate += run;
    else b.steep += run;
  }
  return b;
}

export interface Climb {
  startDistance: number;
  endDistance: number;
  gain: number;
  /** Average gradient in percent. */
  averageGrade: number;
  /** Steepest 100 m stretch in percent. */
  maxGrade: number;
  startEle: number;
  endEle: number;
}

/**
 * Finds sustained climbs: stretches that gain at least `minGain` metres without
 * dropping more than `maxDip` metres from their highest point or levelling off for `maxFlat` metres.
 */
export function findClimbs(points: readonly TrackPoint[], options: { minGain?: number; maxDip?: number; maxFlat?: number } = {}): Climb[] {
  const minGain = options.minGain ?? 40;
  const maxDip = options.maxDip ?? 15;
  const maxFlat = options.maxFlat ?? 500;
  const s = resampleElevation(points, 50);
  const climbs: Climb[] = [];
  let i = 0;
  while (i < s.length - 1) {
    let low = i;
    // Walk to a local low point.
    while (low < s.length - 1 && s[low + 1]!.ele <= s[low]!.ele) low++;
    let high = low;
    let j = low;
    while (j < s.length - 1) {
      j++;
      if (s[j]!.ele > s[high]!.ele + 2) high = j;
      else if (s[high]!.ele - s[j]!.ele > maxDip) break;
      // A long level stretch also ends the climb.
      else if (s[j]!.d - s[high]!.d > maxFlat) break;
    }
    const gain = s[high]!.ele - s[low]!.ele;
    if (gain >= minGain && high > low) {
      let maxGrade = 0;
      for (let k = low + 2; k <= high; k += 1) {
        const g = ((s[k]!.ele - s[k - 2]!.ele) / (s[k]!.d - s[k - 2]!.d)) * 100;
        if (g > maxGrade) maxGrade = g;
      }
      const run = s[high]!.d - s[low]!.d;
      climbs.push({
        startDistance: s[low]!.d,
        endDistance: s[high]!.d,
        gain,
        averageGrade: (gain / run) * 100,
        maxGrade: Math.max(maxGrade, (gain / run) * 100),
        startEle: s[low]!.ele,
        endEle: s[high]!.ele,
      });
    }
    i = Math.max(high, low) + 1;
  }
  return climbs;
}

/**
 * A rough climb category from the common "length in metres times average gradient" score.
 * 4 is the easiest; "HC" is beyond category 1.
 */
export function climbCategory(c: Pick<Climb, 'startDistance' | 'endDistance' | 'averageGrade'>): '4' | '3' | '2' | '1' | 'HC' | null {
  const score = (c.endDistance - c.startDistance) * c.averageGrade;
  if (score >= 80_000) return 'HC';
  if (score >= 64_000) return '1';
  if (score >= 32_000) return '2';
  if (score >= 16_000) return '3';
  if (score >= 8_000) return '4';
  return null;
}

/** Splits a route into `days` stages of roughly equal effort (distance plus 100 m per 1 km of climbing). */
export function splitIntoStages(points: readonly TrackPoint[], days: number): number[] {
  if (days <= 1 || points.length < 3) return [0, points.length - 1];
  const effort: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const climb = typeof a.ele === 'number' && typeof b.ele === 'number' ? Math.max(0, b.ele - a.ele) : 0;
    effort.push((effort[i - 1] ?? 0) + haversine(a, b) + climb * 10);
  }
  const total = effort[effort.length - 1] ?? 0;
  const cuts = [0];
  let j = 0;
  for (let d = 1; d < days; d++) {
    const target = (total * d) / days;
    while (j < effort.length - 1 && (effort[j] ?? 0) < target) j++;
    if (j > (cuts[cuts.length - 1] ?? 0) && j < points.length - 1) cuts.push(j);
  }
  cuts.push(points.length - 1);
  return cuts;
}

/** Removes points within `radius` metres of the zone centre, splitting segments where points were removed. */
export function trimPrivacyZone<T extends LatLng>(segments: readonly (readonly T[])[], zone: { lat: number; lon: number; radius: number } | null): T[][] {
  if (!zone || zone.radius <= 0) return segments.map((s) => [...s]);
  const out: T[][] = [];
  for (const seg of segments) {
    let cur: T[] = [];
    for (const p of seg) {
      if (haversine(p, zone) < zone.radius) {
        if (cur.length > 1) out.push(cur);
        cur = [];
      } else cur.push(p);
    }
    if (cur.length > 1) out.push(cur);
  }
  return out;
}
