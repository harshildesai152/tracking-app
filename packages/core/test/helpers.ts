import { destination } from '../src/geo';
import type { LatLng, TrackPoint } from '../src/types';

/** Builds a line from a start point and a list of [bearing, distance] legs, one vertex per `step` metres. */
export function walk(start: LatLng, legs: Array<[number, number]>, step = 10): TrackPoint[] {
  const out: TrackPoint[] = [{ ...start }];
  let cur = start;
  for (const [b, dist] of legs) {
    for (let d = step; d <= dist + 1e-9; d += step) {
      cur = destination(cur, b, step);
      out.push({ ...cur });
    }
  }
  return out;
}

export const ORIGIN: LatLng = { lat: 46.5, lon: 7.9 };
