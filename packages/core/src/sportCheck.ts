import { haversine } from './geo';
import type { Sport, TrackPoint } from './types';

/**
 * Spotting a wrong activity type (added in 0.2.31): walking picked on a train, a car picked for
 * a walk. It only looks at speed and steps, so it suggests; the person decides.
 */

const FOOT: ReadonlySet<Sport> = new Set<Sport>(['walking', 'hiking', 'trekking', 'running']);
const BIKE: ReadonlySet<Sport> = new Set<Sport>(['road-cycling', 'gravel-cycling', 'mountain-biking']);
const MOTOR: ReadonlySet<Sport> = new Set<Sport>(['car', 'two-wheeler', 'transit']);

export interface SportCheckInput {
  sport: Sport;
  /** Metres covered. */
  distance: number;
  /** Milliseconds of moving time over that distance. */
  movingTime: number;
  /** Top speed in m/s, when known. */
  maxSpeed?: number | null;
  /** Steps counted over the same stretch, or null when steps weren't counted. */
  steps?: number | null;
}

export interface SportSuggestion {
  /** What looks wrong: far too fast for the type, a bit too fast, too slow, or walking pace in a vehicle. */
  kind: 'vehicle' | 'faster' | 'slower' | 'on-foot';
  /** Average moving speed, km/h. */
  speedKmh: number;
  /** Types that would fit, the likeliest first. Never includes the current type. */
  suggest: Sport[];
}

/** Returns a suggestion when the speed doesn't fit the type, or null when it fits or it's too early to tell. */
export function checkSport(i: SportCheckInput): SportSuggestion | null {
  if (i.distance < 1000 || i.movingTime < 3 * 60_000) return null;
  const kmh = i.distance / 1000 / (i.movingTime / 3_600_000);
  const stepsPerKm = i.steps != null ? i.steps / (i.distance / 1000) : null;
  const fewSteps = stepsPerKm != null && stepsPerKm < 200;
  const round = Math.round(kmh * 10) / 10;
  const without = (list: Sport[]) => list.filter((s) => s !== i.sport);
  const vehicles = (): Sport[] => (kmh >= 60 ? ['transit', 'car', 'two-wheeler'] : ['car', 'two-wheeler', 'transit']);

  if (FOOT.has(i.sport)) {
    if (kmh > 30 || (kmh > 22 && fewSteps)) return { kind: 'vehicle', speedKmh: round, suggest: without(vehicles()) };
    if (i.sport !== 'running' && kmh > 10) {
      const run = kmh <= 18 && !fewSteps;
      return { kind: 'faster', speedKmh: round, suggest: without(run ? ['running', 'road-cycling'] : ['road-cycling', 'running']) };
    }
    if (i.sport === 'running' && kmh < 5.5) return { kind: 'slower', speedKmh: round, suggest: ['walking', 'hiking'] };
    return null;
  }
  if (BIKE.has(i.sport)) {
    if (kmh > 55) return { kind: 'vehicle', speedKmh: round, suggest: without(['two-wheeler', 'car', 'transit']) };
    return null;
  }
  if (MOTOR.has(i.sport)) {
    // Moving time already leaves out traffic stops, so a slow average with a low top speed is walking.
    const slowTop = i.maxSpeed != null && i.maxSpeed < 4.2;
    if (kmh < 7 && slowTop && i.movingTime >= 10 * 60_000) return { kind: 'on-foot', speedKmh: round, suggest: ['walking', 'running'] };
  }
  return null;
}

/**
 * Distance and time over the last `windowMs` of a recording, from its last segment backwards,
 * for checking the type while recording without the earlier part (the walk to the station)
 * hiding a fast stretch.
 */
export function recentMovement(segments: readonly (readonly TrackPoint[])[], windowMs = 5 * 60_000): { distance: number; time: number } {
  const seg = [...segments].reverse().find((s) => s.length > 1);
  if (!seg) return { distance: 0, time: 0 };
  const last = seg[seg.length - 1] as TrackPoint;
  if (last.time === undefined) return { distance: 0, time: 0 };
  let distance = 0;
  let first = last;
  for (let k = seg.length - 2; k >= 0; k--) {
    const p = seg[k] as TrackPoint;
    if (p.time === undefined || last.time - p.time > windowMs) break;
    distance += haversine(p, seg[k + 1] as TrackPoint);
    first = p;
  }
  return { distance, time: last.time - (first.time ?? last.time) };
}
