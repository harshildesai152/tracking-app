import { haversine } from './geo';
import type { LatLng } from './types';

/** Rounds of the same loop found in one track. */
export interface Rounds {
  /** Whole rounds completed. */
  count: number;
  /** Typical length of one round in metres. */
  roundLength: number;
  /** Index into the input points where each counted round starts, in order. */
  starts: number[];
  /** Index into the input points where the last counted round ends. */
  end: number;
}

export interface RoundsOptions {
  /** A pass counts when the track comes this close to the gate point (metres). */
  gateRadius?: number;
  /** The track must go at least this far from the gate between two passes (metres). */
  awayRadius?: number;
  /** Shortest loop that counts as a round (metres). */
  minLoop?: number;
}

const CHECKPOINTS = 8;

interface P {
  x: number;
  y: number;
  d: number;
  i: number;
}

/**
 * Counts how many times a track went round the same loop, such as laps of a park or
 * a running track. It looks for the point on the track that was passed most often in
 * the same direction, with a real loop between passes, and keeps only rounds of a
 * similar length, so a side trip or an out-and-back does not count as a round.
 * Returns null when fewer than one full round is found.
 */
export function countRounds(points: Array<LatLng & { d?: number }>, opts: RoundsOptions = {}): Rounds | null {
  if (points.length < 10) return null;
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lon0 = points[0]!.lon;
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111_320;
  const ky = 110_540;

  // Distance along the track: the caller's own when given, so indices line up with its charts.
  const along: number[] = [];
  let run = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.d !== undefined) run = p.d;
    else if (i > 0) run += haversine(points[i - 1]!, p);
    along.push(run);
  }
  const total = along[along.length - 1]! - along[0]!;
  const minLoop = opts.minLoop ?? 100;
  if (total < minLoop * 2) return null;

  // Even spacing keeps the work bounded on long tracks and stops slow walking from adding passes.
  const step = Math.max(8, total / 2500);
  const pts: P[] = [];
  for (let i = 0; i < points.length; i++) {
    const last = pts[pts.length - 1];
    if (last && along[i]! - last.d < step && i < points.length - 1) continue;
    const p = points[i]!;
    pts.push({ x: (p.lon - lon0) * kx, y: (p.lat - lat0) * ky, d: along[i]!, i });
  }
  const n = pts.length;
  if (n < 10) return null;

  const rIn = Math.max(opts.gateRadius ?? 20, step * 0.75);
  const rOut = rIn * 1.5;
  const away = Math.max(opts.awayRadius ?? 35, rOut + 5);
  const rIn2 = rIn * rIn;
  const rOut2 = rOut * rOut;
  const away2 = away * away;

  // Direction of travel at each point, from the points about 20 m either side.
  const span = Math.max(1, Math.round(20 / step));
  const heading = pts.map((_, k) => {
    const a = pts[Math.max(0, k - span)]!;
    const b = pts[Math.min(n - 1, k + span)]!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  });
  const sameWay = (h1: number, h2: number) => {
    let diff = Math.abs(h1 - h2) % (2 * Math.PI);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    return diff < Math.PI / 3;
  };

  let best: Rounds | null = null;
  const gateStep = n > 1500 ? 2 : 1;
  for (let g = 0; g < n; g += gateStep) {
    const gp = pts[g]!;
    // Every time the track comes through the gate, at its closest point.
    const passes: number[] = [];
    let inside = false;
    let closest = -1;
    let closestD2 = Infinity;
    let farthest2 = 0;
    let lastD = -Infinity;
    for (let k = 0; k < n; k++) {
      const p = pts[k]!;
      const dx = p.x - gp.x;
      const dy = p.y - gp.y;
      const d2 = dx * dx + dy * dy;
      if (inside) {
        if (d2 < closestD2) {
          closestD2 = d2;
          closest = k;
        }
        if (d2 > rOut2) {
          passes.push(closest);
          lastD = pts[closest]!.d;
          inside = false;
          farthest2 = d2;
        }
        continue;
      }
      if (d2 > farthest2) farthest2 = d2;
      if (d2 < rIn2 && (passes.length === 0 || (p.d - lastD >= minLoop && farthest2 >= away2))) {
        inside = true;
        closest = k;
        closestD2 = d2;
      }
    }
    if (inside) passes.push(closest);
    if (passes.length < 2) continue;

    // Keep the passes made in the most common direction.
    let way: number[] = [];
    for (const ref of passes) {
      const group = passes.filter((q) => sameWay(heading[q]!, heading[ref]!));
      if (group.length > way.length) way = group;
    }
    if (way.length < 2) continue;

    // The typical length of a round, from the gaps between passes.
    const lengths = way.slice(1).map((q, j) => pts[q]!.d - pts[way[j]!]!.d);
    const sorted = [...lengths].sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    if (median < minLoop) continue;
    // A typical round, with a few checkpoints along it.
    let ref = 0;
    lengths.forEach((len, j) => {
      if (Math.abs(len - median) < Math.abs(lengths[ref]! - median)) ref = j;
    });
    const checkpoints: P[] = [];
    {
      const a = way[ref]!;
      const b = way[ref + 1]!;
      const d0 = pts[a]!.d;
      let k = a;
      for (let c = 0; c < CHECKPOINTS; c++) {
        const target = d0 + (lengths[ref]! * (c + 0.5)) / CHECKPOINTS;
        while (k < b && pts[k]!.d < target) k++;
        checkpoints.push(pts[k]!);
      }
    }
    // Each full trip round the checkpoints of a typical round, in order, so a detour of
    // about the same length through the same spot does not count, and a longer gap (a
    // side trip, or a pass the GPS missed) still counts its real rounds.
    // Checkpoints sit closer together on a small loop, so the reach shrinks with it.
    const reach = Math.min(rOut, Math.max(12, median / 8));
    const reach2 = reach * reach;
    const cycles = (indices: number[]): number[] => {
      const found: number[] = [];
      let need = 0;
      let cycleStart = indices[0] ?? 0;
      for (const k of indices) {
        const cp = checkpoints[need]!;
        const dx = pts[k]!.x - cp.x;
        const dy = pts[k]!.y - cp.y;
        if (dx * dx + dy * dy > reach2) continue;
        if (need === 0) cycleStart = k;
        need++;
        if (need === CHECKPOINTS) {
          found.push(cycleStart);
          need = 0;
        }
      }
      return found;
    };
    const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, q) => from + q);

    const starts: number[] = [];
    let end = -1;
    let sum = 0;
    let counted = 0;
    lengths.forEach((len, j) => {
      if (len < median * 0.6) return;
      const found = cycles(range(way[j]!, way[j + 1]!));
      if (!found.length) return;
      if (len <= median * 1.6) {
        starts.push(pts[way[j]!]!.i);
        sum += len;
        counted++;
      } else {
        for (const k of found.slice(0, Math.max(1, Math.round(len / median)))) starts.push(pts[k]!.i);
      }
      end = pts[way[j + 1]!]!.i;
    });
    // Starting and finishing at the same spot away from the gate: the bit after the last
    // pass and the bit before the first one can make one more round between them.
    if (starts.length) {
      const first = way[0]!;
      const last = way[way.length - 1]!;
      const ends = pts[n - 1]!.d - pts[last]!.d + pts[first]!.d - pts[0]!.d;
      if (ends >= median * 0.6 && cycles([...range(last, n - 1), ...range(0, first)]).length) {
        starts.unshift(pts[0]!.i);
        end = pts[n - 1]!.i;
      }
    }
    if (!starts.length) continue;
    const roundLength = counted ? sum / counted : median;
    if (!best || starts.length > best.count) best = { count: starts.length, roundLength, starts, end };
  }
  return best;
}

/** Which round (1-based) a point at this index falls in, or null outside the counted rounds. */
export function roundAt(r: Rounds, index: number): number | null {
  if (index < r.starts[0]! || index > r.end) return null;
  let k = 0;
  while (k + 1 < r.starts.length && r.starts[k + 1]! <= index) k++;
  return k + 1;
}
