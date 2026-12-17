import { bboxOf, haversine } from './geo';
import type { LatLng } from './types';

/** Tracks smaller than this share of the whole view would draw as a dot. */
export const MAP_FOCUS_MIN_SHARE = 1 / 15;
/** Tracks whose middle is within this of the latest track count as the same area. */
export const MAP_FOCUS_AREA_M = 25_000;

export interface FocusTrack {
  points: readonly LatLng[];
  startedAt: number;
}

function spanOf(points: readonly LatLng[]): number {
  const b = bboxOf(points);
  return b ? haversine({ lat: b.south, lon: b.west }, { lat: b.north, lon: b.east }) : 0;
}

function middleOf(points: readonly LatLng[]): LatLng | null {
  const b = bboxOf(points);
  return b ? { lat: (b.south + b.north) / 2, lon: (b.west + b.east) / 2 } : null;
}

/**
 * The points a small overview map should fit to. Normally all of them. But when every track is tiny
 * next to the distance between them (two short walks in different cities), fitting to all would draw
 * each one as a dot, so it fits to the area of the latest track instead and says so with `partial`.
 */
export function mapFocus(tracks: readonly FocusTrack[]): { points: LatLng[]; partial: boolean } {
  const withPoints = tracks.filter((t) => t.points.length > 0);
  const all = withPoints.flatMap((t) => t.points);
  if (withPoints.length < 2) return { points: all, partial: false };
  const whole = spanOf(all);
  const biggest = Math.max(...withPoints.map((t) => spanOf(t.points)));
  if (whole <= 0 || biggest >= whole * MAP_FOCUS_MIN_SHARE) return { points: all, partial: false };
  const latest = withPoints.reduce((a, b) => (b.startedAt > a.startedAt ? b : a));
  const centre = middleOf(latest.points)!;
  const near = withPoints.filter((t) => haversine(middleOf(t.points)!, centre) <= MAP_FOCUS_AREA_M);
  return { points: near.flatMap((t) => t.points), partial: near.length < withPoints.length };
}
