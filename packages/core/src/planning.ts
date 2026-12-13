import { haversine } from './geo';
import type { LatLng } from './types';
import { formatClock, formatDistance, formatElevation, type UnitSystem } from './units';

/**
 * Where a new stop fits best "along the way": the position between two existing stops
 * that adds the least extra straight-line distance. With fewer than two stops it goes last.
 */
export function bestInsertIndex(stops: readonly LatLng[], p: LatLng): number {
  if (stops.length < 2) return stops.length;
  let best = 1;
  let bestExtra = Infinity;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1] as LatLng;
    const b = stops[i] as LatLng;
    const extra = haversine(a, p) + haversine(p, b) - haversine(a, b);
    if (extra < bestExtra) {
      bestExtra = extra;
      best = i;
    }
  }
  return best;
}

/** True when the last stop is the start again, so the route ends where it began. */
export function isClosedLoop(stops: readonly LatLng[]): boolean {
  if (stops.length < 3) return false;
  const a = stops[0] as LatLng;
  const b = stops[stops.length - 1] as LatLng;
  return haversine(a, b) < 1;
}

export interface RecordingNotificationContent {
  title: string;
  text: string;
  paused: boolean;
  /** Short status bar chip text; empty means the chip shows the running timer. */
  chip: string;
  /** Changes only when what the notification shows changes (the timer runs by itself). */
  key: string;
}

/** What the ongoing notification says while a recording runs or is paused. */
export function recordingNotificationContent(
  rec: { status: string; elapsed: number; stats: { distance: number; elevationGain: number; elevationLoss: number } },
  units: UnitSystem,
  activityLabel: string,
): RecordingNotificationContent {
  const paused = rec.status === 'paused';
  const text = `${formatDistance(rec.stats.distance, units)} · ↑${formatElevation(rec.stats.elevationGain, units)} · ↓${formatElevation(rec.stats.elevationLoss, units)}`;
  const title = paused ? `${formatClock(rec.elapsed)} · Paused` : `Recording ${activityLabel.toLowerCase()}`;
  // Short text for the status bar chip on Android 16 and later, such as "0:08h" (hours:minutes).
  // Some phones only show the chip with text, so it is always set; it changes once a minute.
  const mins = Math.floor(rec.elapsed / 60_000);
  const chip = paused ? 'Paused' : `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}h`;
  return { title, text, paused, chip, key: `${title}|${text}|${paused}|${chip}` };
}
