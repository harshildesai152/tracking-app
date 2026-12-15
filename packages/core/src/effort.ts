import type { Sport } from './types';

interface SportModel {
  /** Flat-ground speed in km/h. */
  flatSpeed: number;
  /** Metres of climbing that add one hour. */
  climbPerHour: number;
  /** Metres of descent that add one hour (steep descents slow walkers too). */
  descentPerHour: number;
}

/**
 * Simple Naismith-style models. They are deliberately conservative and are replaced by
 * the user's own average speeds once enough activities are recorded.
 */
export const SPORT_MODELS: Record<Sport, SportModel> = {
  hiking: { flatSpeed: 4, climbPerHour: 600, descentPerHour: 1200 },
  trekking: { flatSpeed: 3.5, climbPerHour: 500, descentPerHour: 1000 },
  walking: { flatSpeed: 4.5, climbPerHour: 700, descentPerHour: 1500 },
  running: { flatSpeed: 9, climbPerHour: 1000, descentPerHour: 3000 },
  'road-cycling': { flatSpeed: 22, climbPerHour: 700, descentPerHour: Infinity },
  'gravel-cycling': { flatSpeed: 17, climbPerHour: 600, descentPerHour: Infinity },
  'mountain-biking': { flatSpeed: 12, climbPerHour: 500, descentPerHour: 2500 },
  // Average door-to-door speeds; climbing does not slow a vehicle noticeably.
  car: { flatSpeed: 45, climbPerHour: Infinity, descentPerHour: Infinity },
  'two-wheeler': { flatSpeed: 38, climbPerHour: Infinity, descentPerHour: Infinity },
  transit: { flatSpeed: 40, climbPerHour: Infinity, descentPerHour: Infinity },
};

/** Estimated duration in milliseconds. `personalFlatSpeed` (km/h) overrides the default. */
export function estimateDuration(
  sport: Sport,
  distance: number,
  gain: number,
  loss: number,
  personalFlatSpeed?: number,
): number {
  const m = SPORT_MODELS[sport];
  const speed = personalFlatSpeed && personalFlatSpeed > 0 ? personalFlatSpeed : m.flatSpeed;
  const hours = distance / 1000 / speed + (Number.isFinite(m.climbPerHour) ? gain / m.climbPerHour : 0) + (Number.isFinite(m.descentPerHour) ? loss / m.descentPerHour : 0);
  return Math.round(hours * 3_600_000);
}

export type Difficulty = 'easy' | 'moderate' | 'difficult';

/**
 * Difficulty from distance and climbing, scaled per sport. Terrain tags (for example
 * sac_scale or mtb:scale from OpenStreetMap) can raise it via `technicalLevel`.
 */
export function estimateDifficulty(
  sport: Sport,
  distance: number,
  gain: number,
  technicalLevel: 0 | 1 | 2 = 0,
): Difficulty {
  if (sport === 'car' || sport === 'two-wheeler' || sport === 'transit') return distance < 50_000 ? 'easy' : distance < 200_000 ? 'moderate' : 'difficult';
  const cycling = sport === 'road-cycling' || sport === 'gravel-cycling' || sport === 'mountain-biking';
  const distKm = distance / 1000;
  // Effort score: kilometres plus climbing expressed as equivalent flat kilometres.
  const score = cycling ? distKm / 4 + gain / 100 : distKm + gain / 100;
  let level = score < 10 ? 0 : score < 22 ? 1 : 2;
  level = Math.max(level, technicalLevel);
  return (['easy', 'moderate', 'difficult'] as const)[level] as Difficulty;
}
