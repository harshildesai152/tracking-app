import { haversine } from './geo';
import type { FixFilterOptions } from './stats';
import type { LatLng, TrackPoint } from './types';

/**
 * Turning the raw GPS fixes of a recording into the line that is drawn and measured.
 *
 * The phone stores every usable fix while recording. Cleaning happens when the line is read,
 * so nothing is lost if the rules improve later, and the same rules give the live line,
 * the saved line, the stats and the replay. The steps:
 *  1. Drop fixes with a poor accuracy radius, unless no better fix came for a while
 *     (then a rough position is better than a straight line through buildings).
 *  2. Drop Wi-Fi and cell positions inside a GPS recording: they carry no speed of their own.
 *  3. Keep every real move: when the phone's Doppler speed says it is moving, a few metres are
 *     enough, so curves and small turns keep their shape. When it is standing still, a fix only
 *     counts once it is further away than the accuracy radius.
 *  4. Drop single and double fixes that jump out and straight back (multipath spikes), and
 *     fixes that claim to stand still while jumping far in a few seconds.
 *  5. Fold the GPS wander while standing still (traffic light, arriving home) into one place,
 *     keeping the arrival and departure times, so the stop shows as a stop and not a zig-zag.
 */
export interface CleanOptions extends FixFilterOptions {
  /** Fixes up to this accuracy radius are used only to bridge a stretch with no better fix. */
  fallbackAccuracy?: number;
  /** A stretch with no good fix for at least this long (ms) is bridged with rougher fixes. */
  bridgeAfter?: number;
  /** Smallest radius (m) of a place where the track stood still. */
  stopRadius?: number;
  /** Shortest stay (ms) that is folded into one place. */
  stopDuration?: number;
}

const DEFAULTS = {
  maxAccuracy: 35,
  minDistance: 4,
  maxSpeed: 70,
  stationarySpeed: 0.5,
  fallbackAccuracy: 100,
  bridgeAfter: 15_000,
  stopRadius: 15,
  stopDuration: 20_000,
};

const valid = (p: TrackPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/** True when a fix may be stored by the recorder at all; everything else is decided when cleaning. */
export function usableFix(prev: TrackPoint | undefined, next: TrackPoint, fallbackAccuracy = DEFAULTS.fallbackAccuracy): boolean {
  if (!valid(next)) return false;
  if (next.accuracy !== undefined && next.accuracy > fallbackAccuracy) return false;
  if (!prev) return true;
  if (prev.time !== undefined && next.time !== undefined && next.time <= prev.time) return false;
  return true;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

/** Step 1 and 2: which fixes are good enough to use. */
function pickUsable(seg: readonly TrackPoint[], o: Required<CleanOptions>): TrackPoint[] {
  const pts = seg.filter(valid);
  const withSpeed = pts.filter((p) => p.speed !== undefined).length;
  // In a recording where the GPS gives speeds, a fix without one came from Wi-Fi or cell towers.
  const gpsTrack = pts.length >= 5 && withSpeed >= pts.length * 0.8;
  const good = pts.map((p) => (p.accuracy === undefined || p.accuracy <= o.maxAccuracy) && (!gpsTrack || p.speed !== undefined));
  const out: TrackPoint[] = [];
  let i = 0;
  while (i < pts.length) {
    if (good[i]) {
      out.push(pts[i] as TrackPoint);
      i++;
      continue;
    }
    // A run of rough fixes: use it only when it lasts long enough that leaving it out would
    // draw a straight line across the stretch (under a flyover, between tall buildings).
    let j = i;
    while (j < pts.length && !good[j]) j++;
    const before = out[out.length - 1]?.time;
    const after = j < pts.length ? pts[j]!.time : undefined;
    const runStart = before ?? pts[i]!.time;
    const runEnd = after ?? pts[j - 1]!.time;
    if (runStart !== undefined && runEnd !== undefined && runEnd - runStart >= o.bridgeAfter) {
      for (let k = i; k < j; k++) {
        const p = pts[k] as TrackPoint;
        // Wi-Fi and cell positions in a GPS recording are never used, not even to bridge.
        if ((p.accuracy === undefined || p.accuracy <= o.fallbackAccuracy) && (!gpsTrack || p.speed !== undefined)) out.push(p);
      }
    }
    i = j;
  }
  return out;
}

/**
 * Step 3: whether a fix is a real move from the last kept one.
 * Exported as the live rule too; see acceptFix in stats.ts.
 */
export function isRealMove(prev: TrackPoint, next: TrackPoint, options: FixFilterOptions = {}): boolean {
  const minDistance = options.minDistance ?? DEFAULTS.minDistance;
  const maxSpeed = options.maxSpeed ?? DEFAULTS.maxSpeed;
  const stationarySpeed = options.stationarySpeed ?? DEFAULTS.stationarySpeed;
  const d = haversine(prev, next);
  let dt: number | undefined;
  if (prev.time !== undefined && next.time !== undefined) {
    dt = (next.time - prev.time) / 1000;
    if (dt <= 0) return false;
    if (d / dt > maxSpeed) return false;
  }
  const acc = next.accuracy ?? prev.accuracy ?? 0;
  const prevAcc = prev.accuracy ?? acc;
  const moving = next.speed === undefined ? undefined : next.speed >= stationarySpeed;
  if (moving === true) {
    if (d < minDistance) return false;
    // The phone measures its own speed from the Doppler shift. A fix that implies a much higher
    // speed over a few seconds jumped (reflections off buildings), it did not travel.
    if (dt !== undefined && dt <= 10 && d > Math.max(acc, 10) && d / dt > (next.speed as number) * 2.5 + 8) return false;
    return true;
  }
  const uncertainty = Math.max(minDistance, (acc + prevAcc) / 2);
  if (d < uncertainty) return false;
  if (moving === false) {
    if (d < uncertainty * 2.5) return false;
    // "Not moving" but far away soon after: a reflection, not a move.
    if (dt !== undefined && dt <= 30 && d / dt > 4) return false;
    if (dt !== undefined && dt <= 300 && d > uncertainty * 5 + 50) return false;
  }
  return true;
}

/** Step 4: removes fixes that jump out and come straight back, one or two at a time. */
function removeJumps(pts: TrackPoint[]): TrackPoint[] {
  let cur = pts;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const out: TrackPoint[] = [];
    let i = 0;
    while (i < cur.length) {
      const a = out[out.length - 1];
      const b = cur[i] as TrackPoint;
      const c = cur[i + 1];
      const d = cur[i + 2];
      if (a && c && shortSpan(a, c, 30_000)) {
        const slack = Math.max(20, 2 * (b.accuracy ?? 0));
        if (haversine(a, b) + haversine(b, c) > 2 * haversine(a, c) + slack && haversine(a, b) > slack / 2) {
          i++;
          changed = true;
          continue;
        }
      }
      if (a && c && d && shortSpan(a, d, 30_000)) {
        const slack = Math.max(40, 2 * Math.max(b.accuracy ?? 0, c.accuracy ?? 0));
        const detour = haversine(a, b) + haversine(b, c) + haversine(c, d);
        if (detour > 2 * haversine(a, d) + slack && haversine(a, b) > slack / 2 && haversine(c, d) > slack / 2) {
          i += 2;
          changed = true;
          continue;
        }
      }
      out.push(b);
      i++;
    }
    cur = out;
    if (!changed) break;
  }
  return cur;
}

/**
 * Step 4b (added in 0.2.31): removes fixes that land well behind the way of travel at a speed no
 * one walks backwards, then the track carries on forward. On a train or in a car the phone
 * sometimes hands over an old position late, which drew a line back and across again.
 * A real turn-around keeps going the new way, so the next fix is behind too and nothing is removed.
 */
function removeBacktracks(pts: TrackPoint[]): TrackPoint[] {
  let cur = pts;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    const out: TrackPoint[] = [];
    for (let i = 0; i < cur.length; i++) {
      const a = out[out.length - 1];
      const b = cur[i] as TrackPoint;
      const c = cur[i + 1];
      if (a && c && a.time !== undefined && b.time !== undefined && c.time !== undefined && c.time - a.time <= 120_000 && b.time > a.time) {
        const kx = 111_320 * Math.cos((a.lat * Math.PI) / 180);
        const ky = 110_540;
        const acx = (c.lon - a.lon) * kx;
        const acy = (c.lat - a.lat) * ky;
        const ac = Math.hypot(acx, acy);
        if (ac >= 50) {
          const along = ((b.lon - a.lon) * kx * acx + (b.lat - a.lat) * ky * acy) / ac;
          const back = -along;
          const slack = Math.max(60, 2 * (b.accuracy ?? 0));
          if (back > slack && back / ((b.time - a.time) / 1000) > 5) {
            changed = true;
            continue;
          }
        }
      }
      out.push(b);
    }
    cur = out;
    if (!changed) break;
  }
  return cur;
}

const shortSpan = (a: TrackPoint, b: TrackPoint, limit: number) => a.time !== undefined && b.time !== undefined && b.time - a.time <= limit;

/** Step 5: folds the wander while standing still into the place where the stay began. */
function foldStops(pts: TrackPoint[], o: Required<CleanOptions>): TrackPoint[] {
  const out: TrackPoint[] = [];
  let i = 0;
  while (i < pts.length) {
    const anchor = pts[i] as TrackPoint;
    if (anchor.time === undefined) {
      out.push(anchor);
      i++;
      continue;
    }
    const radius = Math.max(o.stopRadius, (anchor.accuracy ?? 0) * 1.5);
    let j = i + 1;
    while (j < pts.length && haversine(anchor, pts[j] as TrackPoint) <= radius) j++;
    const last = pts[j - 1] as TrackPoint;
    const span = j - 1 > i && last.time !== undefined ? last.time - anchor.time : 0;
    if (span >= o.stopDuration && j - i >= 3) {
      const stay = pts.slice(i, j);
      const speeds = stay.filter((p) => p.speed !== undefined).map((p) => p.speed as number);
      // A slow climb also stays inside a small circle for a while; only fold real stays.
      const still = speeds.length >= stay.length / 2 ? median(speeds) < o.stationarySpeed : haversine(anchor, last) < radius * 0.6;
      if (still) {
        const eles = stay.filter((p) => p.ele !== undefined).map((p) => p.ele as number);
        const ele = eles.length ? eles.reduce((s, e) => s + e, 0) / eles.length : undefined;
        const at = (p: TrackPoint): TrackPoint => {
          const q: TrackPoint = { lat: anchor.lat, lon: anchor.lon, speed: 0 };
          if (ele !== undefined) q.ele = ele;
          if (p.time !== undefined) q.time = p.time;
          if (anchor.accuracy !== undefined) q.accuracy = anchor.accuracy;
          return q;
        };
        out.push(at(anchor), at(last));
        i = j;
        continue;
      }
    }
    out.push(anchor);
    i++;
  }
  return out;
}

/** Cleans one segment of raw fixes into the line that is drawn and measured. */
export function cleanSegment(seg: readonly TrackPoint[], options: CleanOptions = {}): TrackPoint[] {
  const o = { ...DEFAULTS, ...options } as Required<CleanOptions>;
  const usable = pickUsable(seg, o);
  const kept: TrackPoint[] = [];
  for (const p of usable) {
    const prev = kept[kept.length - 1];
    if (!prev || isRealMove(prev, p, o)) kept.push(p);
  }
  // Keep the last fix of a stay so the time spent there is not lost.
  const lastUsable = usable[usable.length - 1];
  const lastKept = kept[kept.length - 1];
  if (lastUsable && lastKept && lastUsable !== lastKept && lastUsable.time !== undefined && lastKept.time !== undefined && lastUsable.time > lastKept.time) {
    kept.push({ ...lastKept, time: lastUsable.time, speed: 0 });
  }
  return foldStops(removeJumps(removeBacktracks(kept)), o);
}

/** Cleans every segment, keeping empty segments so segment numbers still match. */
export function cleanSegments(segments: readonly (readonly TrackPoint[])[], options: CleanOptions = {}): TrackPoint[][] {
  return segments.map((s) => cleanSegment(s, options));
}

/** A stretch with no GPS between two fixes, drawn dashed instead of as a solid straight line. */
export interface TrackGap {
  from: TrackPoint;
  to: TrackPoint;
  /** Index of `from` in the segment. */
  index: number;
  /** Milliseconds without a fix. */
  duration: number;
}

/** Stretches where the GPS gave nothing for at least `minTime` ms and the track jumped `minDistance` metres. */
export function trackGaps(seg: readonly TrackPoint[], minTime = 20_000, minDistance = 80): TrackGap[] {
  const out: TrackGap[] = [];
  for (let i = 1; i < seg.length; i++) {
    const a = seg[i - 1] as TrackPoint;
    const b = seg[i] as TrackPoint;
    if (a.time === undefined || b.time === undefined) continue;
    const dt = b.time - a.time;
    const d = haversine(a, b);
    if (dt >= minTime && d >= minDistance && !steadyMove(a, b, d, dt)) out.push({ from: a, to: b, index: i - 1, duration: dt });
  }
  return out;
}

/**
 * Added in 0.2.31: a short break in the fixes at speed, where the distance fits the speed the
 * phone measured on both sides (a train or car going straight on), is not drawn as a gap.
 * Before, every 20 s without a fix on a train showed as dashes.
 */
function steadyMove(a: TrackPoint, b: TrackPoint, d: number, dt: number): boolean {
  if (a.speed === undefined || b.speed === undefined || dt > 60_000) return false;
  const v = (a.speed + b.speed) / 2;
  if (v < 5) return false;
  const implied = d / (dt / 1000);
  return implied >= v * 0.6 && implied <= v * 1.5;
}

/** Splits a segment at its gaps: solid parts with GPS, and the straight links across the gaps. */
export function splitAtGaps(seg: readonly TrackPoint[], minTime?: number, minDistance?: number): { parts: TrackPoint[][]; gaps: TrackGap[] } {
  const gaps = trackGaps(seg, minTime, minDistance);
  const parts: TrackPoint[][] = [];
  let start = 0;
  for (const g of gaps) {
    parts.push(seg.slice(start, g.index + 1));
    start = g.index + 1;
  }
  parts.push(seg.slice(start));
  return { parts: parts.filter((p) => p.length > 1), gaps };
}

/**
 * Small arrowheads along a line, every `spacing` metres, pointing the way it was travelled.
 * Each arrow is a short open V (three points) for drawing with a line layer.
 */
export function directionArrows(points: readonly LatLng[], spacing: number, size = spacing * 0.12): LatLng[][] {
  const out: LatLng[][] = [];
  if (points.length < 2 || spacing <= 0) return out;
  let next = spacing / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as LatLng;
    const b = points[i] as LatLng;
    const len = haversine(a, b);
    while (len > 0 && walked + len >= next) {
      const f = (next - walked) / len;
      const tip = { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
      // Direction in a local flat frame, metres per degree.
      const kx = 111_320 * Math.cos((tip.lat * Math.PI) / 180);
      const ky = 110_540;
      const dx = (b.lon - a.lon) * kx;
      const dy = (b.lat - a.lat) * ky;
      const n = Math.hypot(dx, dy) || 1;
      const ux = dx / n;
      const uy = dy / n;
      const back = (side: number): LatLng => {
        // 35° either side of the way back.
        const c = Math.cos((35 * Math.PI) / 180);
        const s = Math.sin((35 * Math.PI) / 180) * side;
        const bx = -ux * c - -uy * s;
        const by = -uy * c + -ux * s;
        return { lat: tip.lat + (by * size) / ky, lon: tip.lon + (bx * size) / kx };
      };
      out.push([back(1), tip, back(-1)]);
      next += spacing;
    }
    walked += len;
  }
  return out;
}
