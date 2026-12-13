import { haversine, lineLength } from './geo';
import type { LatLng } from './types';

export interface JoinedTrack<T extends LatLng> {
  /** All points in order, with each next track starting right after the previous one ended. */
  points: T[];
  /** Straight links added from the end of one track to the start of the next. */
  connectors: Array<{ from: T; to: T; distance: number }>;
  /** Length of the tracks themselves. */
  trackDistance: number;
  /** Length of the straight links between them. */
  gapDistance: number;
  total: number;
  /** Where each joined track starts in `points`, one entry per track that had points, in order. */
  starts: number[];
}

/**
 * Joins recorded tracks end to start, in the order given. When `allowReverse` is on, a track is
 * flipped if its end is closer to the previous end than its start, so the line stays continuous.
 */
export function joinTracks<T extends LatLng>(tracks: ReadonlyArray<readonly T[]>, allowReverse = false): JoinedTrack<T> {
  const points: T[] = [];
  const connectors: JoinedTrack<T>['connectors'] = [];
  let trackDistance = 0;
  const starts: number[] = [];
  for (const raw of tracks) {
    if (raw.length === 0) continue;
    let t = [...raw];
    const prev = points[points.length - 1];
    if (prev && allowReverse && t.length > 1 && haversine(prev, t[t.length - 1] as T) < haversine(prev, t[0] as T)) t = t.reverse();
    const first = t[0] as T;
    if (prev) {
      const d = haversine(prev, first);
      if (d > 1) connectors.push({ from: prev, to: first, distance: d });
    }
    trackDistance += lineLength(t);
    starts.push(points.length);
    points.push(...t);
  }
  const gapDistance = connectors.reduce((s, c) => s + c.distance, 0);
  return { points, connectors, trackDistance, gapDistance, total: trackDistance + gapDistance, starts };
}

/** Distinct colours for showing many routes on one map. */
export const ROUTE_PALETTE = ['#1E6B94', '#C85A17', '#6A3FC8', '#2E7D32', '#C2185B', '#00838F', '#9E7700', '#5D4037', '#3949AB', '#D84315'] as const;

/** The colour of the n-th joined part (counting from 0), so each part of a joined route stands out. */
export function partColor(n: number): string {
  return ROUTE_PALETTE[((n % ROUTE_PALETTE.length) + ROUTE_PALETTE.length) % ROUTE_PALETTE.length] as string;
}

/**
 * Cuts a joined line back into its parts, given where each part starts. Starts that are out of
 * order or out of range are ignored, so an edited route falls back to one part.
 */
export function splitJoined<T>(points: readonly T[], starts: readonly number[] | null | undefined): T[][] {
  const ok = (starts ?? []).filter((v, i, a) => Number.isInteger(v) && v >= 0 && v < points.length && (i === 0 || v > a[i - 1]!));
  if (ok.length < 2 || ok[0] !== 0) return points.length ? [[...points]] : [];
  return ok.map((from, i) => points.slice(from, ok[i + 1] ?? points.length));
}

/** Colour bands by length, shortest first. Upper limits in metres. */
export const DISTANCE_BANDS = [
  { upTo: 5_000, color: '#2E7D32', label: 'Under 5 km' },
  { upTo: 20_000, color: '#9E9D24', label: '5 to 20 km' },
  { upTo: 50_000, color: '#EF6C00', label: '20 to 50 km' },
  { upTo: Infinity, color: '#C62828', label: 'Over 50 km' },
] as const;

export function colorForDistance(meters: number): string {
  return (DISTANCE_BANDS.find((b) => meters < b.upTo) ?? DISTANCE_BANDS[3]).color;
}
