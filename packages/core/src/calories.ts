import type { Sport } from './types';

/** Weight used for calories until the person enters their own, in kg. */
export const DEFAULT_WEIGHT_KG = 70;

const ON_FOOT: ReadonlySet<Sport> = new Set<Sport>(['walking', 'hiking', 'trekking', 'running']);
const CYCLING: ReadonlySet<Sport> = new Set<Sport>(['road-cycling', 'gravel-cycling', 'mountain-biking']);
/** Average moving speeds (metres per minute) above which on foot or on a bike can't be right: 25 and 60 km/h. */
const FOOT_LIMIT = 25_000 / 60;
const BIKE_LIMIT = 60_000 / 60;

/** Whether the phone's step counter means anything for this sport. */
export function countsSteps(sport: Sport): boolean {
  return ON_FOOT.has(sport);
}

export interface Calories {
  /** Energy burned while moving, in kilocalories (the "calories" on food labels). */
  kcal: number;
  /** True when no body weight was entered and DEFAULT_WEIGHT_KG was used. */
  defaultWeight: boolean;
}

/**
 * Energy burned during an activity, from body weight, moving time, speed and climbing.
 *
 * On foot it uses the ACSM metabolic equations, which give oxygen use from speed and slope:
 * walking 0.1·v + 1.8·v·g + 3.5, running 0.2·v + 0.9·v·g + 3.5 (ml per kg per minute, v in
 * metres per minute, g the climbing per metre). Each litre of oxygen is about 5 kcal. On a bike
 * it uses the Compendium of Physical Activities values for riding speed, plus the work of lifting
 * the body up every metre climbed at about 25% muscle efficiency. Driving returns null.
 */
export function caloriesBurned(a: { sport: Sport; distance: number; movingTime: number; gain: number }, weightKg: number | null): Calories | null {
  const minutes = Math.max(0, a.movingTime) / 60_000;
  if (minutes < 0.5 || a.distance <= 0) return null;
  const kg = weightKg && weightKg > 0 ? weightKg : DEFAULT_WEIGHT_KG;
  const defaultWeight = !(weightKg && weightKg > 0);
  const v = a.distance / minutes; // metres per minute
  const grade = Math.min(0.4, Math.max(0, a.gain) / a.distance);
  // Added in 0.2.31: a speed nobody reaches on foot (over 25 km/h) or on a bike (over 60 km/h)
  // means the wrong activity type was picked, for example walking on a train. No calories then.
  if (ON_FOOT.has(a.sport) && v > FOOT_LIMIT) return null;
  if (CYCLING.has(a.sport) && v > BIKE_LIMIT) return null;

  if (ON_FOOT.has(a.sport)) {
    // Above about 8 km/h people run, even when the activity is called a walk.
    const running = a.sport === 'running' || v > 134;
    const vo2 = running ? 0.2 * v + 0.9 * v * grade + 3.5 : 0.1 * v + 1.8 * v * grade + 3.5;
    return { kcal: Math.round(((vo2 * kg * minutes) / 1000) * 5), defaultWeight };
  }
  if (CYCLING.has(a.sport)) {
    const kmh = v * 0.06;
    const met =
      a.sport === 'mountain-biking' ? 8.5 : kmh < 16 ? 4 : kmh < 19.3 ? 6.8 : kmh < 22.5 ? 8 : kmh < 25.7 ? 10 : kmh < 30.6 ? 12 : 15.8;
    const riding = met * kg * (minutes / 60);
    const climbing = (kg * 9.81 * Math.max(0, a.gain)) / 0.25 / 4184;
    return { kcal: Math.round(riding + climbing), defaultWeight };
  }
  return null;
}

/** Steps per minute of moving time, or null when it can't be told. */
export function cadence(steps: number | null | undefined, movingTime: number): number | null {
  if (!steps || movingTime < 60_000) return null;
  return Math.round(steps / (movingTime / 60_000));
}
