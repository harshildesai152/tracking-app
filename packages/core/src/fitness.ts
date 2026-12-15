import { addDays, daysBetween, dayKey, weekdayOf, type ActivityFact } from './insights';
import type { Sport } from './types';

/**
 * Effort points for one activity: kilometres on the flat plus 1 for every 100 m of climbing,
 * the same scale the app uses for route difficulty. Cycling counts a quarter per kilometre,
 * because a kilometre on a bike takes far less effort. Driving counts nothing.
 */
export function effortScore(a: { sport: Sport; distance: number; gain: number }): number {
  if (a.sport === 'car' || a.sport === 'two-wheeler' || a.sport === 'transit') return 0;
  const cycling = a.sport === 'road-cycling' || a.sport === 'gravel-cycling' || a.sport === 'mountain-biking';
  const km = Math.max(0, a.distance) / 1000;
  return (cycling ? km / 4 : km) + Math.max(0, a.gain) / 100;
}

export interface FitnessDay {
  day: string;
  /** Effort points done that day. */
  load: number;
  /** Average daily load over about six weeks: what you're used to. */
  fitness: number;
  /** Average daily load over about one week: how much you've done lately. */
  fatigue: number;
  /** Fitness minus fatigue: above zero means rested, below zero means tired. */
  form: number;
}

/** Days the two running averages lean on: about six weeks and about one week. */
export const FITNESS_DAYS = 42;
export const FATIGUE_DAYS = 7;

/**
 * Fitness, fatigue and form for each day from `from` to `to`, built from every activity since the
 * first one (up to three years back), with exponentially weighted averages of daily effort.
 */
export function fitnessSeries(
  acts: readonly (ActivityFact & { sport: Sport })[],
  offsetMinutes: number,
  from: string,
  to: string,
): FitnessDay[] {
  const loads = new Map<string, number>();
  let first = from;
  for (const a of acts) {
    const k = dayKey(a.startedAt, offsetMinutes);
    if (k > to) continue;
    loads.set(k, (loads.get(k) ?? 0) + effortScore(a));
    if (k < first) first = k;
  }
  const earliest = addDays(to, -3 * 366);
  if (first < earliest) first = earliest;
  const kf = 1 / FITNESS_DAYS;
  const ka = 1 / FATIGUE_DAYS;
  let fitness = 0;
  let fatigue = 0;
  const out: FitnessDay[] = [];
  const n = daysBetween(first, to);
  for (let i = 0; i <= n; i++) {
    const day = addDays(first, i);
    const load = loads.get(day) ?? 0;
    fitness += (load - fitness) * kf;
    fatigue += (load - fatigue) * ka;
    if (day >= from) out.push({ day, load, fitness, fatigue, form: fitness - fatigue });
  }
  return out;
}

export type FormState = 'fresh' | 'steady' | 'building' | 'tired' | 'resting' | 'starting';

/** Plain words for where form stands, relative to fitness so it suits any level. */
export function formState(d: Pick<FitnessDay, 'fitness' | 'fatigue' | 'form'>): FormState {
  if (d.fitness < 0.05 && d.fatigue < 0.05) return 'resting';
  // Under about 7 effort points a week over six weeks there is too little history to judge form.
  if (d.fitness < 1) return 'starting';
  const r = d.form / Math.max(1, d.fitness);
  if (r > 0.25) return 'fresh';
  if (r > -0.1) return 'steady';
  if (r > -0.5) return 'building';
  return 'tired';
}

export const FORM_LABEL: Record<FormState, { title: string; detail: string }> = {
  fresh: { title: 'Fresh', detail: 'You have done less than usual lately, so you are well rested. A good time for a bigger day.' },
  steady: { title: 'Steady', detail: 'Your recent effort matches what you are used to.' },
  building: { title: 'Building', detail: 'You have done more than usual lately. This is how fitness grows; keep some easy days.' },
  tired: { title: 'Tired', detail: 'Much more than usual lately. An easy day or a rest would help you recover.' },
  starting: { title: 'Getting started', detail: 'Only a little activity so far. The trend becomes useful after a few weeks of regular activities.' },
  resting: { title: 'Resting', detail: 'No recent activities. Your trend starts as soon as you record one.' },
};

export interface WeekTotals {
  /** Monday of the week. */
  start: string;
  count: number;
  distance: number;
  time: number;
  gain: number;
  effort: number;
  activeDays: number;
}

/** Totals for the week that holds `today` (Monday to today) and for the whole week before. */
export function weekSummary(
  acts: readonly (ActivityFact & { sport: Sport })[],
  offsetMinutes: number,
  today: string,
): { thisWeek: WeekTotals; lastWeek: WeekTotals } {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const lastMonday = addDays(monday, -7);
  const make = (start: string): WeekTotals => ({ start, count: 0, distance: 0, time: 0, gain: 0, effort: 0, activeDays: 0 });
  const thisWeek = make(monday);
  const lastWeek = make(lastMonday);
  const days = [new Set<string>(), new Set<string>()];
  for (const a of acts) {
    const k = dayKey(a.startedAt, offsetMinutes);
    const i = k >= monday && k <= today ? 0 : k >= lastMonday && k < monday ? 1 : -1;
    if (i < 0) continue;
    const w = i === 0 ? thisWeek : lastWeek;
    w.count += 1;
    w.distance += a.distance;
    w.time += a.movingTime;
    w.gain += a.gain;
    w.effort += effortScore(a);
    days[i]!.add(k);
  }
  thisWeek.activeDays = days[0]!.size;
  lastWeek.activeDays = days[1]!.size;
  return { thisWeek, lastWeek };
}
