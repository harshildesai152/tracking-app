import { haversine } from './geo';
import type { LatLng, Sport, TrackPoint } from './types';

/**
 * Auto recording: the phone watches during a time window and starts a recording when you move
 * off, then stops it at the end point. These are the rules, kept apart from the phone so they
 * can be tested.
 */

/** Fixed start and end; fixed start only; or no fixed points (starts when you set off anywhere). */
export type AutoMode = 'start-end' | 'start' | 'free';

export interface AutoPoint extends LatLng {
  label: string;
}

export interface AutoRoute {
  id: string;
  name: string;
  sport: Sport;
  mode: AutoMode;
  start: AutoPoint | null;
  end: AutoPoint | null;
  /** Circle around the start and end, in metres. */
  radius: number;
  repeat: 'once' | 'daily' | 'weekdays' | 'days';
  /** For 'days': 1 = Sunday to 7 = Saturday. */
  days: number[];
  /** For 'once': YYYY-MM-DD. */
  date: string | null;
  /** The watching window, in minutes after midnight; `to` before `from` runs past midnight. */
  from: number;
  to: number;
  on: boolean;
  /** For 'free' and 'start': stop after standing still this many minutes; null to stop by hand. */
  stillStopMin: number | null;
  /** A notification when the window opens, as a reminder to have location on. */
  notify: boolean;
  /** The day (YYYY-MM-DD) of the window that already made a recording, so it records once per window. */
  lastRun: string | null;
}

export const AUTO_RADII = [10, 20, 30, 50] as const;

/** Walking speed and up: about 3 km/h. GPS drift while standing still is usually slower. */
export const AUTO_MOVING_SPEED = 0.85;
/** How long movement must last before a recording starts without leaving a circle. */
export const AUTO_SUSTAIN_MS = 10_000;
/**
 * Phone GPS is often 20 to 40 m off, more indoors, so you count as at the start point within
 * the circle plus at least this much (added in build 62; a 10 m circle alone could miss you at home).
 */
export const AUTO_NEAR_SLACK = 30;
/** Starting to move this close to the start point counts, even when the phone never saw you inside it. */
export const AUTO_NEAR_START_M = 500;
/**
 * Added in build 70. When the phone saw you leave the start area (its geofence) but only began
 * watching afterwards, a ride already under way this far from the start point still counts.
 */
export const AUTO_LEFT_START_M = 5000;

/**
 * Added in build 70. A route recorded as a ride or drive starts only once you move at riding
 * speed, so a walk around the office at lunch doesn't start the ride home and use up the day.
 * Null for routes on foot, which start at walking speed as before.
 */
export function autoStartSpeed(sport: Sport): number | null {
  if (sport === 'car' || sport === 'two-wheeler' || sport === 'transit') return 3.5;
  if (sport === 'road-cycling' || sport === 'gravel-cycling' || sport === 'mountain-biking') return 2.5;
  return null;
}

/** At least three fixes in the last 30 seconds at `speed` or faster. */
function fastRecently(buffer: readonly TrackPoint[], speed: number): boolean {
  const last = buffer[buffer.length - 1];
  if (!last || last.time === undefined) return false;
  let n = 0;
  for (let i = buffer.length - 1; i >= 0; i--) {
    const p = buffer[i] as TrackPoint;
    if (p.time === undefined || last.time - p.time > 30_000) break;
    if ((p.speed ?? 0) >= speed) n++;
  }
  return n >= 3;
}

const DAY_MS = 86_400_000;

function localParts(ms: number, offsetMinutes: number) {
  const d = new Date(ms + offsetMinutes * 60_000);
  return { day: d.toISOString().slice(0, 10), weekday: d.getUTCDay() + 1, minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** Whether a route is set to run on a day (YYYY-MM-DD) that falls on `weekday` (1 = Sunday). */
export function autoRunsOn(r: Pick<AutoRoute, 'repeat' | 'days' | 'date'>, day: string, weekday: number): boolean {
  switch (r.repeat) {
    case 'once':
      return r.date === day;
    case 'daily':
      return true;
    case 'weekdays':
      return weekday >= 2 && weekday <= 6;
    case 'days':
      return r.days.includes(weekday);
  }
}

/**
 * The day (YYYY-MM-DD) whose window is open at `nowMs`, or null when no window is open.
 * A window that runs past midnight belongs to the day it started.
 */
export function autoOpenWindow(r: AutoRoute, nowMs: number, offsetMinutes: number): string | null {
  if (!r.on) return null;
  const now = localParts(nowMs, offsetMinutes);
  if (r.from === r.to) return autoRunsOn(r, now.day, now.weekday) ? now.day : null;
  if (r.from < r.to) {
    return now.minute >= r.from && now.minute < r.to && autoRunsOn(r, now.day, now.weekday) ? now.day : null;
  }
  if (now.minute >= r.from && autoRunsOn(r, now.day, now.weekday)) return now.day;
  if (now.minute < r.to) {
    const y = localParts(nowMs - DAY_MS, offsetMinutes);
    if (autoRunsOn(r, y.day, y.weekday)) return y.day;
  }
  return null;
}

/** Whether a route should be watched now: its window is open and it hasn't recorded in this window yet. */
export function autoShouldWatch(r: AutoRoute, nowMs: number, offsetMinutes: number): boolean {
  const day = autoOpenWindow(r, nowMs, offsetMinutes);
  return day !== null && r.lastRun !== day && autoRouteReady(r);
}

/** A route has the points its way of working needs. */
export function autoRouteReady(r: Pick<AutoRoute, 'mode' | 'start' | 'end'>): boolean {
  if (r.mode === 'free') return true;
  if (!r.start) return false;
  return r.mode === 'start' || r.end !== null;
}

/** When the next window of any route opens, from `nowMs`, looking a week ahead; null when none. */
export function autoNextWindow(routes: AutoRoute[], nowMs: number, offsetMinutes: number): { route: AutoRoute; at: number } | null {
  let best: { route: AutoRoute; at: number } | null = null;
  const today = localParts(nowMs, offsetMinutes);
  const midnight = nowMs - today.minute * 60_000 - (new Date(nowMs).getUTCSeconds() * 1000 + new Date(nowMs).getUTCMilliseconds());
  for (const r of routes) {
    if (!r.on || !autoRouteReady(r)) continue;
    for (let k = 0; k <= 7; k++) {
      const at = midnight + k * DAY_MS + r.from * 60_000;
      if (at < nowMs) continue;
      const p = localParts(at, offsetMinutes);
      if (!autoRunsOn(r, p.day, p.weekday) || r.lastRun === p.day) continue;
      if (!best || at < best.at) best = { route: r, at };
      break;
    }
  }
  return best;
}

const moving = (p: TrackPoint) => (p.speed ?? 0) >= AUTO_MOVING_SPEED * 0.7;

/**
 * Walks back from `index` over the fixes where you were already moving, so the recording
 * begins at the last spot you stood still. Returns the index to start the recording from.
 */
export function autoMovementStart(buffer: readonly TrackPoint[], index: number): number {
  let i = Math.min(index, buffer.length - 1);
  while (i > 0 && moving(buffer[i - 1] as TrackPoint)) i--;
  return Math.max(0, i - 1);
}

/**
 * Added in build 76. Some phones report a speed of 0, or none, while you ride. This takes the
 * larger of the reported speed and one worked out from the fix at least 5 seconds before,
 * less how rough both fixes are, so GPS drift while standing still doesn't count as moving.
 */
export function autoFillSpeeds(buffer: readonly TrackPoint[]): TrackPoint[] {
  return buffer.map((p, i) => {
    if (p.time === undefined) return p;
    let j = i - 1;
    while (j >= 0 && (buffer[j]?.time ?? p.time) > p.time - 5000) j--;
    const q = buffer[j];
    if (!q || q.time === undefined) return p;
    const dt = (p.time - q.time) / 1000;
    if (dt <= 0 || dt > 30) return p;
    const d = Math.max(0, haversine(q, p) - ((p.accuracy ?? 10) + (q.accuracy ?? 10)) / 2);
    const worked = d / dt;
    return worked > (p.speed ?? 0) ? { ...p, speed: worked } : p;
  });
}

/** You are outside a circle, allowing for how rough the fix is. */
function clearlyOutside(p: TrackPoint, center: LatLng, radius: number): boolean {
  const d = haversine(p, center);
  const slack = Math.min(p.accuracy ?? 10, 40) * 0.5;
  return d > radius + slack;
}

/** Movement of at least walking speed for `AUTO_SUSTAIN_MS` up to the newest fix, covering some ground. */
function sustainedMove(buffer: readonly TrackPoint[], away?: LatLng): number | null {
  const last = buffer[buffer.length - 1];
  if (!last || last.time === undefined) return null;
  let i = buffer.length - 1;
  while (i > 0 && (buffer[i]?.speed ?? 0) >= AUTO_MOVING_SPEED) i--;
  const first = (buffer[i]?.speed ?? 0) >= AUTO_MOVING_SPEED ? i : i + 1;
  const a = buffer[first];
  if (!a || a.time === undefined || first >= buffer.length - 1) return null;
  if (last.time - a.time < AUTO_SUSTAIN_MS) return null;
  if (haversine(a, last) < 10) return null;
  if (away && haversine(last, away) <= haversine(a, away)) return null;
  return first;
}

/**
 * Looks at the newest fixes during a window and decides whether you have set off.
 * Returns the index in `buffer` to start the recording from, or null to keep waiting.
 * - With a start point: once two fixes in a row are clearly outside the circle, or you keep
 *   moving away from it at walking speed for 10 seconds. When the phone never saw you at the
 *   start in this window, moving away steadily within 500 m of it also counts.
 * - With no fixed points: once you keep moving at walking speed for 10 seconds.
 */
export function autoDeparture(
  buffer: readonly TrackPoint[],
  r: Pick<AutoRoute, 'mode' | 'start' | 'radius'> & { sport?: Sport },
  opts: { leftStart?: boolean } = {},
): number | null {
  buffer = autoFillSpeeds(buffer);
  const n = buffer.length;
  if (n < 2) return null;
  const gate = r.sport ? autoStartSpeed(r.sport) : null;
  if (gate !== null && !fastRecently(buffer, gate)) return null;
  if (r.mode === 'free' || !r.start) {
    const s = sustainedMove(buffer);
    return s === null ? null : autoMovementStart(buffer, s + 1);
  }
  const start = r.start;
  const a = buffer[n - 2] as TrackPoint;
  const b = buffer[n - 1] as TrackPoint;
  // Two fixes outside, while moving or well away, so GPS drift at home doesn't start a recording.
  const out =
    clearlyOutside(a, start, r.radius) &&
    clearlyOutside(b, start, r.radius) &&
    (moving(a) || moving(b) || haversine(b, start) > r.radius + 2 * AUTO_NEAR_SLACK);
  // Leaving counts after having been at the start point during this window, allowing for rough GPS.
  const near = (p: TrackPoint) => haversine(p, start) <= r.radius + Math.max(AUTO_NEAR_SLACK, Math.min(p.accuracy ?? 10, 50));
  const wasIn = buffer.some(near);
  if (out && wasIn) {
    let lastIn = n - 1;
    while (lastIn > 0 && !near(buffer[lastIn] as TrackPoint)) lastIn--;
    return autoMovementStart(buffer, lastIn + 1);
  }
  if (wasIn) {
    const s = sustainedMove(buffer, start);
    return s === null ? null : autoMovementStart(buffer, s + 1);
  }
  // Not seen at the start this window (for example, the watch began after you stepped out, or
  // GPS placed you a little away): moving off steadily near it still counts.
  // After the phone saw you leave the start area, a ride further on still counts (riding speed only).
  const reach = opts.leftStart && gate !== null ? AUTO_LEFT_START_M : AUTO_NEAR_START_M;
  if (haversine(b, start) > reach) return null;
  const s = sustainedMove(buffer, start);
  return s === null ? null : autoMovementStart(buffer, s + 1);
}

/**
 * You have reached the end point's circle. Since build 74 it allows the same extra room as the
 * start point (at least 30 m), because phone GPS is often that far off and a 10 m circle alone
 * could keep a ride recording after you parked.
 */
export function autoArrived(p: TrackPoint, r: Pick<AutoRoute, 'mode' | 'end' | 'radius'>): boolean {
  if (r.mode !== 'start-end' || !r.end) return false;
  return haversine(p, r.end) <= r.radius + Math.max(AUTO_NEAR_SLACK, Math.min(p.accuracy ?? 10, 50));
}

/** How long you have stood within `within` metres of the newest fix, in ms. */
export function autoStillFor(buffer: readonly TrackPoint[], within = 25): number {
  const last = buffer[buffer.length - 1];
  if (!last || last.time === undefined) return 0;
  let since = last.time;
  for (let i = buffer.length - 2; i >= 0; i--) {
    const p = buffer[i] as TrackPoint;
    if (p.time === undefined || haversine(p, last) > within) break;
    since = p.time;
  }
  return last.time - since;
}

/** Keeps only the fixes from the last `keepMs` before the newest one. */
export function autoTrimBuffer(buffer: TrackPoint[], keepMs: number): TrackPoint[] {
  const last = buffer[buffer.length - 1]?.time;
  if (last === undefined) return buffer;
  const i = buffer.findIndex((p) => p.time !== undefined && last - p.time <= keepMs);
  return i <= 0 ? buffer : buffer.slice(i);
}
