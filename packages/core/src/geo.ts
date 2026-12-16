import type { BBox, LatLng } from './types';

/** Mean Earth radius in metres (IUGG). */
export const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Initial bearing from a to b in degrees, 0 to 360 clockwise from north. */
export function bearing(a: LatLng, b: LatLng): number {
  const phi1 = toRad(a.lat);
  const phi2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Signed smallest difference between two bearings, in degrees from -180 to 180. */
export function bearingDelta(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Point reached by travelling `distance` metres from `start` on `bearingDeg`. */
export function destination(start: LatLng, bearingDeg: number, distance: number): LatLng {
  const delta = distance / EARTH_RADIUS_M;
  const theta = toRad(bearingDeg);
  const phi1 = toRad(start.lat);
  const lambda1 = toRad(start.lon);
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta),
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
    );
  return { lat: toDeg(phi2), lon: ((toDeg(lambda2) + 540) % 360) - 180 };
}

/** Cumulative distance in metres at each vertex; the first entry is 0. */
export function cumulativeDistances(line: readonly LatLng[]): number[] {
  const out: number[] = new Array(line.length);
  let total = 0;
  for (let i = 0; i < line.length; i++) {
    if (i > 0) total += haversine(line[i - 1] as LatLng, line[i] as LatLng);
    out[i] = total;
  }
  return out;
}

export function lineLength(line: readonly LatLng[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += haversine(line[i - 1] as LatLng, line[i] as LatLng);
  return total;
}

export interface SegmentProjection {
  /** Closest point on the segment. */
  point: LatLng;
  /** Position along the segment from 0 (start) to 1 (end). */
  t: number;
  /** Distance from the query point to the closest point, in metres. */
  distance: number;
}

/**
 * Projects `p` onto segment a→b using a local equirectangular plane centred on `p`.
 * Accurate to well under a metre for segments up to a few kilometres long.
 */
export function projectOnSegment(p: LatLng, a: LatLng, b: LatLng): SegmentProjection {
  const kx = Math.cos(toRad(p.lat)) * EARTH_RADIUS_M;
  const ky = EARTH_RADIUS_M;
  const ax = toRad(a.lon - p.lon) * kx;
  const ay = toRad(a.lat - p.lat) * ky;
  const bx = toRad(b.lon - p.lon) * kx;
  const by = toRad(b.lat - p.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : -(ax * dx + ay * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const point = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
  return { point, t, distance: haversine(p, point) };
}

export interface LineProjection extends SegmentProjection {
  /** Index of the segment start vertex. */
  index: number;
  /** Distance along the line to the projected point, in metres. */
  distanceAlong: number;
}

/**
 * Closest point on a polyline, optionally searching only segments `from` to `to` (inclusive).
 * `cumulative` must come from {@link cumulativeDistances} for the same line.
 */
export function projectOnLine(
  p: LatLng,
  line: readonly LatLng[],
  cumulative: readonly number[],
  from = 0,
  to = line.length - 2,
): LineProjection | null {
  if (line.length === 0) return null;
  if (line.length === 1) {
    const only = line[0] as LatLng;
    return { point: only, t: 0, distance: haversine(p, only), index: 0, distanceAlong: 0 };
  }
  const start = Math.max(0, from);
  const end = Math.min(line.length - 2, to);
  let best: LineProjection | null = null;
  for (let i = start; i <= end; i++) {
    const a = line[i] as LatLng;
    const b = line[i + 1] as LatLng;
    const proj = projectOnSegment(p, a, b);
    if (!best || proj.distance < best.distance) {
      const segLen = (cumulative[i + 1] as number) - (cumulative[i] as number);
      best = { ...proj, index: i, distanceAlong: (cumulative[i] as number) + segLen * proj.t };
    }
  }
  return best;
}

/** Point at `distanceAlong` metres from the start of the line, clamped to its ends. */
export function pointAlong(
  line: readonly LatLng[],
  cumulative: readonly number[],
  distanceAlong: number,
): LatLng {
  if (line.length === 0) throw new Error('pointAlong: empty line');
  if (distanceAlong <= 0) return line[0] as LatLng;
  const total = cumulative[cumulative.length - 1] as number;
  if (distanceAlong >= total) return line[line.length - 1] as LatLng;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((cumulative[mid] as number) <= distanceAlong) lo = mid;
    else hi = mid;
  }
  const a = line[lo] as LatLng;
  const b = line[hi] as LatLng;
  const segLen = (cumulative[hi] as number) - (cumulative[lo] as number);
  const t = segLen === 0 ? 0 : (distanceAlong - (cumulative[lo] as number)) / segLen;
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}

export function bboxOf(points: readonly LatLng[]): BBox | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const p of points) {
    if (p.lon < west) west = p.lon;
    if (p.lon > east) east = p.lon;
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
  }
  return { west, south, east, north };
}

/** Douglas–Peucker simplification with a tolerance in metres. Keeps the first and last points. */
export function simplify<T extends LatLng>(points: readonly T[], tolerance: number): T[] {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop() as [number, number];
    let maxDist = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = projectOnSegment(points[i] as T, points[first] as T, points[last] as T).distance;
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Eight-point compass name for a bearing, for spoken guidance. */
export function compassName(bearingDeg: number): string {
  const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  return names[Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8] as string;
}

/**
 * Whether a line snapped to roads still stands for the recorded one: it starts and ends near the
 * recorded start and end and has about the same length. A road matcher can hand back only the part
 * near a road (a walk across fields comes back as a few metres of highway), and that line must not
 * replace the recording.
 */
export function matchCoversTrack(recorded: readonly LatLng[], matched: readonly LatLng[]): boolean {
  if (recorded.length < 2) return true;
  if (matched.length < 2) return false;
  const len = lineLength(recorded);
  const near = Math.max(60, len * 0.15);
  if (haversine(recorded[0]!, matched[0]!) > near) return false;
  if (haversine(recorded[recorded.length - 1]!, matched[matched.length - 1]!) > near) return false;
  const ratio = lineLength(matched) / Math.max(1, len);
  return ratio >= 0.6 && ratio <= 1.7;
}

/** A stored road line, or null when any of its parts doesn't cover the matching recorded part. */
export function usableMatchedLine(recorded: ReadonlyArray<readonly LatLng[]>, matched: LatLng[][] | null): LatLng[][] | null {
  if (!matched || !matched.length) return null;
  const rec = recorded.filter((s) => s.length >= 2);
  if (rec.length !== matched.length) return matchCoversTrack(rec.flat(), matched.flat()) ? matched : null;
  return rec.every((s, i) => matchCoversTrack(s, matched[i]!)) ? matched : null;
}
