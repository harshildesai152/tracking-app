import {
  activitySeries,
  bestEfforts,
  computeSplits,
  cumulativeClimb,
  ELEVATION_RULES,
  RIDE_EFFORTS,
  RUN_EFFORTS,
  type ActivitySample,
  type BestEffort,
  type Split,
  type TrackPoint,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { useMemo } from 'react';
import { usesSpeed } from './sports';

/** "You went running." and the like, for the timeline and the activity page. */
export const ACTIVITY_VERB: Record<Activity['sport'], string> = {
  hiking: 'went hiking',
  walking: 'went for a walk',
  running: 'went running',
  'road-cycling': 'went for a road ride',
  'gravel-cycling': 'went for a gravel ride',
  'mountain-biking': 'went mountain biking',
  trekking: 'went trekking',
  car: 'went for a drive',
  'two-wheeler': 'went for a ride',
  transit: 'took a train or bus',
};

/** Below this speed (m/s) the pace chart shows a gap, because you were standing still. */
export const STOPPED_SPEED = 0.5;

export interface ActivityAnalysis {
  series: ActivitySample[];
  splits: Split[];
  efforts: BestEffort[];
  /** Climb so far at each sample. */
  climb: number[];
  /** Speed at each sample, or undefined while stopped. */
  movingSpeed: Array<number | undefined>;
  hasElevation: boolean;
  hasTime: boolean;
  speedSport: boolean;
}

/** Everything the activity page, charts and map cursor need, computed from the stored points. */
export function useActivityAnalysis(a: Activity | null | undefined, segments: readonly TrackPoint[][], units: 'metric' | 'imperial'): ActivityAnalysis | null {
  return useMemo(() => {
    if (!a || !segments.length) return null;
    const source = a.elevationSource;
    const series = activitySeries(segments, { elevationSource: source });
    if (series.length < 2) return null;
    const speedSport = usesSpeed(a.sport);
    const splits = computeSplits(segments, { length: units === 'imperial' ? 1609.344 : 1000, elevationSource: source });
    const efforts = bestEfforts(series, speedSport ? RIDE_EFFORTS : RUN_EFFORTS);
    const climb = cumulativeClimb(series, ELEVATION_RULES[source].threshold);
    const movingSpeed = series.map((s) => (s.speed !== undefined && s.speed >= STOPPED_SPEED ? s.speed : undefined));
    return {
      series,
      splits,
      efforts,
      climb,
      movingSpeed,
      hasElevation: series.some((s) => s.ele !== undefined),
      hasTime: series[series.length - 1]!.t > 0,
      speedSport,
    };
  }, [a, segments, units]);
}

/** "6:05" for a pace, without the unit, for chart labels. */
export function paceLabel(mps: number, units: 'metric' | 'imperial'): string {
  if (mps <= 0) return '–';
  const s = (units === 'imperial' ? 1609.344 : 1000) / mps;
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** "0:42" or "1:05:10" from milliseconds. */
export function clockLabel(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Short distance label for chart axes: "2.4 km", "800 m". */
export function axisDistance(m: number, units: 'metric' | 'imperial'): string {
  if (units === 'imperial') return `${(m / 1609.344).toFixed(m < 16093 ? 1 : 0)} mi`;
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

export const EFFORT_NAMES: Record<number, string> = {
  400: '400 m',
  1000: '1 km',
  1609.344: '1 mile',
  5000: '5 km',
  10000: '10 km',
  20000: '20 km',
  21097.5: 'Half marathon',
  40000: '40 km',
  42195: 'Marathon',
  100000: '100 km',
};
