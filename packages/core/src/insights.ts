import { countsSteps } from './calories';
import type { Sport } from './types';

/** The few facts about a finished activity that goals, streaks, challenges and analytics need. */
export interface ActivityFact {
  startedAt: number;
  sport: Sport;
  distance: number;
  movingTime: number;
  gain: number;
  maxSpeed?: number;
  averageSpeed?: number;
  /** Steps the phone's step sensor counted, or null/undefined when it didn't count them. */
  steps?: number | null;
}

export interface DayTotal {
  distance: number;
  time: number;
  count: number;
  gain: number;
}

const DAY = 86_400_000;

/** The local calendar day of a moment, as YYYY-MM-DD, for a time zone offset in minutes east of UTC. */
export function dayKey(ms: number, offsetMinutes: number): string {
  return new Date(ms + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Moves a YYYY-MM-DD day by a number of days. */
export function addDays(key: string, days: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Days from one YYYY-MM-DD to another (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** 0 = Sunday to 6 = Saturday, for a YYYY-MM-DD day. */
export function weekdayOf(key: string): number {
  return new Date(`${key}T00:00:00Z`).getUTCDay();
}

/** The last `n` days up to and including `today`, oldest first. */
export function lastDays(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
}

/** Totals per local day. */
export function dailyTotals(acts: readonly ActivityFact[], offsetMinutes: number): Map<string, DayTotal> {
  const out = new Map<string, DayTotal>();
  for (const a of acts) {
    const k = dayKey(a.startedAt, offsetMinutes);
    const t = out.get(k) ?? { distance: 0, time: 0, count: 0, gain: 0 };
    t.distance += a.distance;
    t.time += a.movingTime;
    t.count += 1;
    t.gain += a.gain;
    out.set(k, t);
  }
  return out;
}

export type GoalKind = 'time' | 'distance' | 'activities';

export interface DailyGoal {
  kind: GoalKind;
  /** Milliseconds for time, metres for distance, a count for activities. */
  value: number;
  /** Which sports count. Empty means all. */
  sports: Sport[];
}

export const FOOT_SPORTS: Sport[] = ['walking', 'hiking', 'running', 'trekking'];

/** How far a day is towards the goal: 0 to 1 (can pass 1). */
export function goalProgress(total: DayTotal | undefined, goal: DailyGoal): number {
  if (!total || goal.value <= 0) return 0;
  const v = goal.kind === 'time' ? total.time : goal.kind === 'distance' ? total.distance : total.count;
  return v / goal.value;
}

/** Only the activities whose sport counts for a goal or challenge. */
export function forSports<T extends { sport: Sport }>(acts: readonly T[], sports: readonly Sport[]): T[] {
  return sports.length ? acts.filter((a) => sports.includes(a.sport)) : [...acts];
}

export interface Streak {
  /** Days in a row the goal was met, up to today (a streak stays alive until today is over). */
  current: number;
  best: number;
  todayDone: boolean;
}

/** Streaks from the set of days the goal was met. */
export function streaks(metDays: ReadonlySet<string>, today: string): Streak {
  const todayDone = metDays.has(today);
  let current = 0;
  for (let d = todayDone ? today : addDays(today, -1); metDays.has(d); d = addDays(d, -1)) current++;
  let best = 0;
  for (const d of metDays) {
    if (metDays.has(addDays(d, -1))) continue;
    let n = 0;
    for (let x = d; metDays.has(x); x = addDays(x, 1)) n++;
    best = Math.max(best, n);
  }
  return { current, best: Math.max(best, current), todayDone };
}

/** The days a goal was met. */
export function goalDays(acts: readonly ActivityFact[], goal: DailyGoal, offsetMinutes: number): Set<string> {
  const totals = dailyTotals(forSports(acts, goal.sports), offsetMinutes);
  const out = new Set<string>();
  for (const [k, t] of totals) if (goalProgress(t, goal) >= 1) out.add(k);
  return out;
}

// ---------------------------------------------------------------------------
// Daily step goal.

export const STEP_GOAL_DEFAULT = 8000;
export const STEP_GOAL_MIN = 1000;
export const STEP_GOAL_MAX = 50_000;
export const STEP_GOAL_PRESETS = [3000, 5000, 7500, 10_000, 12_500, 15_000];

/** Average step length in metres, for walks and runs saved without a step count. */
const STRIDE_M = { walk: 0.75, run: 1.0 };

/** One activity's steps: the step sensor's count when there is one, otherwise an estimate from the distance on foot. Other sports have none. */
export function stepsOf(a: ActivityFact): { steps: number; estimated: boolean } {
  if (!countsSteps(a.sport)) return { steps: 0, estimated: false };
  if (a.steps != null && a.steps > 0) return { steps: Math.round(a.steps), estimated: false };
  if (a.distance <= 0) return { steps: 0, estimated: false };
  return { steps: Math.round(a.distance / (a.sport === 'running' ? STRIDE_M.run : STRIDE_M.walk)), estimated: true };
}

export interface DaySteps {
  steps: number;
  /** Some of the day's steps are estimated from distance. */
  estimated: boolean;
}

/** Steps per local day, from walks, hikes, treks and runs. */
export function dailySteps(acts: readonly ActivityFact[], offsetMinutes: number): Map<string, DaySteps> {
  const out = new Map<string, DaySteps>();
  for (const a of acts) {
    const s = stepsOf(a);
    if (s.steps <= 0) continue;
    const k = dayKey(a.startedAt, offsetMinutes);
    const t = out.get(k) ?? { steps: 0, estimated: false };
    t.steps += s.steps;
    t.estimated ||= s.estimated;
    out.set(k, t);
  }
  return out;
}

/**
 * Each day's steps from recorded activities and from the phone's all-day step counter. The phone's
 * count already holds the steps of recorded walks, so a day takes whichever is larger rather than both.
 */
export function mergeDaySteps(recorded: ReadonlyMap<string, DaySteps>, phone: Readonly<Record<string, number>>): Map<string, DaySteps> {
  const out = new Map<string, DaySteps>(recorded);
  for (const [k, v] of Object.entries(phone)) {
    const n = Math.round(v);
    const r = out.get(k);
    if (n > 0 && (!r || n > r.steps)) out.set(k, { steps: n, estimated: false });
  }
  return out;
}

/** The days the step goal was reached. */
export function stepGoalDays(steps: ReadonlyMap<string, DaySteps>, target: number): Set<string> {
  const out = new Set<string>();
  if (target <= 0) return out;
  for (const [k, t] of steps) if (t.steps >= target) out.add(k);
  return out;
}

/** Keeps a step goal in range, rounded to 500 steps. */
export function clampStepGoal(n: number): number {
  if (!Number.isFinite(n)) return STEP_GOAL_DEFAULT;
  return Math.min(STEP_GOAL_MAX, Math.max(STEP_GOAL_MIN, Math.round(n / 500) * 500));
}

/**
 * A daily step target from a saved plan. A step plan keeps its number; an older time, distance or
 * activity plan becomes about the same walking in steps (100 steps a minute, 0.75 m a step).
 */
export function stepGoalFrom(goal: { kind: string; value: number } | null | undefined): number {
  if (!goal) return STEP_GOAL_DEFAULT;
  switch (goal.kind) {
    case 'steps':
      return clampStepGoal(goal.value);
    case 'time':
      return clampStepGoal((goal.value / 60_000) * 100);
    case 'distance':
      return clampStepGoal(goal.value / STRIDE_M.walk);
    default:
      return STEP_GOAL_DEFAULT;
  }
}

export type ChallengeKind = 'streak' | 'distance' | 'time' | 'climb' | 'count';

export interface ChallengeDef {
  id: string;
  title: string;
  description: string;
  kind: ChallengeKind;
  /** Streak: days in a row. Distance: metres. Time: ms. Climb: metres. Count: activities. */
  target: number;
  /** How many days the challenge lasts from the day it is joined. */
  days: number;
  sports: Sport[];
  /** For streak challenges, what each day needs. */
  perDay?: DailyGoal;
}

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'walk-7',
    title: '7-day walking streak',
    description: 'Walk, hike or run for 30 minutes every day for a week.',
    kind: 'streak',
    target: 7,
    days: 7,
    sports: FOOT_SPORTS,
    perDay: { kind: 'time', value: 30 * 60_000, sports: FOOT_SPORTS },
  },
  {
    id: 'walk-30',
    title: '30 days on foot',
    description: 'Walk, hike or run for at least 20 minutes every day for 30 days.',
    kind: 'streak',
    target: 30,
    days: 30,
    sports: FOOT_SPORTS,
    perDay: { kind: 'time', value: 20 * 60_000, sports: FOOT_SPORTS },
  },
  { id: 'km-50', title: '50 km in 30 days', description: 'Cover 50 km on foot or by bike within 30 days.', kind: 'distance', target: 50_000, days: 30, sports: [] },
  { id: 'hours-10', title: '10 active hours in 30 days', description: 'Spend 10 hours moving within 30 days.', kind: 'time', target: 10 * 3_600_000, days: 30, sports: [] },
  { id: 'climb-1000', title: '1,000 m of climbing in 30 days', description: 'Climb 1,000 m in total within 30 days.', kind: 'climb', target: 1000, days: 30, sports: [] },
  { id: 'ten-in-14', title: '10 activities in 2 weeks', description: 'Record 10 activities within 14 days.', kind: 'count', target: 10, days: 14, sports: [] },
];

export interface ChallengeProgress {
  value: number;
  target: number;
  fraction: number;
  done: boolean;
  /** Days left, counting today; 0 once it is over. */
  daysLeft: number;
  /** Over without reaching the target. */
  missed: boolean;
}

/** Progress of a challenge joined on `joinedDay` (YYYY-MM-DD), counting activities from that day on. */
export function challengeProgress(def: ChallengeDef, joinedDay: string, acts: readonly ActivityFact[], offsetMinutes: number, today: string): ChallengeProgress {
  const end = addDays(joinedDay, def.days - 1);
  const inWindow = forSports(acts, def.sports).filter((a) => {
    const k = dayKey(a.startedAt, offsetMinutes);
    return k >= joinedDay && k <= end;
  });
  let value = 0;
  if (def.kind === 'streak' && def.perDay) {
    const met = goalDays(inWindow, def.perDay, offsetMinutes);
    // The longest run of days in a row inside the window.
    value = streaks(met, end < today ? end : today).best;
  } else if (def.kind === 'distance') value = inWindow.reduce((s, a) => s + a.distance, 0);
  else if (def.kind === 'time') value = inWindow.reduce((s, a) => s + a.movingTime, 0);
  else if (def.kind === 'climb') value = inWindow.reduce((s, a) => s + a.gain, 0);
  else value = inWindow.length;
  const done = value >= def.target;
  const daysLeft = Math.max(0, daysBetween(today, end) + 1);
  return { value, target: def.target, fraction: Math.min(1, value / def.target), done, daysLeft, missed: !done && daysLeft === 0 };
}

export interface PeriodBucket {
  /** First day of the bucket, YYYY-MM-DD. */
  start: string;
  distance: number;
  time: number;
  count: number;
  gain: number;
}

/** Totals for each of the last `n` weeks (weeks start on Monday), oldest first. */
export function weeklyBuckets(acts: readonly ActivityFact[], offsetMinutes: number, today: string, n: number): PeriodBucket[] {
  const back = (weekdayOf(today) + 6) % 7;
  const thisMonday = addDays(today, -back);
  const out: PeriodBucket[] = Array.from({ length: n }, (_, i) => ({ start: addDays(thisMonday, (i - n + 1) * 7), distance: 0, time: 0, count: 0, gain: 0 }));
  const first = out[0]!.start;
  for (const a of acts) {
    const k = dayKey(a.startedAt, offsetMinutes);
    if (k < first || k > today) continue;
    const i = Math.floor(daysBetween(first, k) / 7);
    const b = out[i];
    if (!b) continue;
    b.distance += a.distance;
    b.time += a.movingTime;
    b.count += 1;
    b.gain += a.gain;
  }
  return out;
}

/** Totals for each of the last `n` months, oldest first. */
export function monthlyBuckets(acts: readonly ActivityFact[], offsetMinutes: number, today: string, n: number): PeriodBucket[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const out: PeriodBucket[] = Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return { start: d.toISOString().slice(0, 10), distance: 0, time: 0, count: 0, gain: 0 };
  });
  const index = new Map(out.map((b, i) => [b.start.slice(0, 7), i]));
  for (const a of acts) {
    const i = index.get(dayKey(a.startedAt, offsetMinutes).slice(0, 7));
    if (i === undefined) continue;
    const b = out[i]!;
    b.distance += a.distance;
    b.time += a.movingTime;
    b.count += 1;
    b.gain += a.gain;
  }
  return out;
}

/** How many activities started in each hour of the day (0 to 23), local time. */
export function hourHistogram(acts: readonly ActivityFact[], offsetMinutes: number): number[] {
  const out = new Array<number>(24).fill(0);
  for (const a of acts) out[new Date(a.startedAt + offsetMinutes * 60_000).getUTCHours()]! += 1;
  return out;
}

/** Distance on each weekday, Monday first. */
export function weekdayDistance(acts: readonly ActivityFact[], offsetMinutes: number): number[] {
  const out = new Array<number>(7).fill(0);
  for (const a of acts) out[(weekdayOf(dayKey(a.startedAt, offsetMinutes)) + 6) % 7]! += a.distance;
  return out;
}

export interface SportShare {
  sport: Sport;
  count: number;
  distance: number;
  time: number;
}

/** Totals per sport, largest moving time first. */
export function sportShares(acts: readonly ActivityFact[]): SportShare[] {
  const m = new Map<Sport, SportShare>();
  for (const a of acts) {
    const s = m.get(a.sport) ?? { sport: a.sport, count: 0, distance: 0, time: 0 };
    s.count += 1;
    s.distance += a.distance;
    s.time += a.movingTime;
    m.set(a.sport, s);
  }
  return [...m.values()].sort((a, b) => b.time - a.time);
}

/** Change from one value to another as a fraction, or null when there was nothing before. */
export function change(before: number, now: number): number | null {
  return before > 0 ? (now - before) / before : null;
}

// ---------------------------------------------------------------------------
// Date ranges, for the Statistics and Analytics filters.

export interface DayRange {
  /** First day, YYYY-MM-DD, included. */
  from: string;
  /** Last day, YYYY-MM-DD, included. */
  to: string;
}

export type RangePreset = 'week' | 'month' | 'last30' | 'last90' | 'year' | 'lastYear' | 'all';

export const RANGE_PRESET_LABEL: Record<RangePreset, string> = {
  week: 'This week',
  month: 'This month',
  last30: 'Last 30 days',
  last90: 'Last 90 days',
  year: 'This year',
  lastYear: 'Last year',
  all: 'All time',
};

/** The days a preset covers, ending today (Monday starts the week). `first` is the oldest activity's day. */
export function presetRange(p: RangePreset, today: string, first?: string): DayRange {
  const y = Number(today.slice(0, 4));
  switch (p) {
    case 'week':
      return { from: addDays(today, -((weekdayOf(today) + 6) % 7)), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'last90':
      return { from: addDays(today, -89), to: today };
    case 'year':
      return { from: `${y}-01-01`, to: today };
    case 'lastYear':
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case 'all':
      return { from: first && first < today ? first : today, to: today };
  }
}

/** Activities that started on a day inside the range. */
export function inRange<T extends ActivityFact>(acts: readonly T[], r: DayRange, offsetMinutes: number): T[] {
  return acts.filter((a) => {
    const k = dayKey(a.startedAt, offsetMinutes);
    return k >= r.from && k <= r.to;
  });
}

/** The same number of days just before a range, to compare against. */
export function previousRange(r: DayRange): DayRange {
  const n = daysBetween(r.from, r.to) + 1;
  return { from: addDays(r.from, -n), to: addDays(r.from, -1) };
}

export type BucketUnit = 'day' | 'week' | 'month' | 'year';

/** A bar size that keeps a chart readable: days up to a month, weeks up to half a year, then months, then years. */
export function unitFor(r: DayRange): BucketUnit {
  const n = daysBetween(r.from, r.to) + 1;
  return n <= 31 ? 'day' : n <= 183 ? 'week' : n <= 3 * 366 ? 'month' : 'year';
}

function bucketStart(day: string, unit: BucketUnit): string {
  if (unit === 'day') return day;
  if (unit === 'week') return addDays(day, -((weekdayOf(day) + 6) % 7));
  if (unit === 'month') return `${day.slice(0, 7)}-01`;
  return `${day.slice(0, 4)}-01-01`;
}

function nextStart(start: string, unit: BucketUnit): string {
  if (unit === 'day') return addDays(start, 1);
  if (unit === 'week') return addDays(start, 7);
  const y = Number(start.slice(0, 4));
  const m = Number(start.slice(5, 7));
  if (unit === 'month') return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return `${y + 1}-01-01`;
}

/** Totals for each day, week, month or year in the range, oldest first, empty ones included. */
export function rangeBuckets(acts: readonly ActivityFact[], r: DayRange, offsetMinutes: number, unit: BucketUnit = unitFor(r)): PeriodBucket[] {
  const out: PeriodBucket[] = [];
  const index = new Map<string, PeriodBucket>();
  for (let s = bucketStart(r.from, unit); s <= r.to && out.length < 400; s = nextStart(s, unit)) {
    const b = { start: s, distance: 0, time: 0, count: 0, gain: 0 };
    out.push(b);
    index.set(s, b);
  }
  for (const a of inRange(acts, r, offsetMinutes)) {
    const b = index.get(bucketStart(dayKey(a.startedAt, offsetMinutes), unit));
    if (!b) continue;
    b.distance += a.distance;
    b.time += a.movingTime;
    b.count += 1;
    b.gain += a.gain;
  }
  return out;
}

/** Running total of distance for each day of the range, for a "this period against the last" line. */
export function cumulativeDistance(acts: readonly ActivityFact[], r: DayRange, offsetMinutes: number): number[] {
  const n = daysBetween(r.from, r.to) + 1;
  const daily = new Array<number>(Math.max(0, n)).fill(0);
  for (const a of inRange(acts, r, offsetMinutes)) {
    const i = daysBetween(r.from, dayKey(a.startedAt, offsetMinutes));
    if (i >= 0 && i < n) daily[i]! += a.distance;
  }
  let sum = 0;
  return daily.map((d) => (sum += d));
}

/** Activities started in the morning (5 to 12), afternoon (12 to 17), evening (17 to 21) and night. */
export function timeOfDaySplit(acts: readonly ActivityFact[], offsetMinutes: number): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (const a of acts) {
    const h = new Date(a.startedAt + offsetMinutes * 60_000).getUTCHours();
    out[h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3] += 1;
  }
  return out;
}

/** How many activities fall in each distance band; `edges` are band limits in metres, ascending. */
export function distanceHistogram(acts: readonly ActivityFact[], edges: readonly number[]): number[] {
  const out = new Array<number>(edges.length + 1).fill(0);
  for (const a of acts) {
    let i = 0;
    while (i < edges.length && a.distance >= edges[i]!) i++;
    out[i]! += 1;
  }
  return out;
}

export interface RangeRecords<T> {
  longest?: T;
  mostClimb?: T;
  longestTime?: T;
  fastest?: T;
}

/** Bests among some activities. Fastest average only counts activities over 500 m. */
export function recordsOf<T extends ActivityFact>(acts: readonly T[]): RangeRecords<T> {
  const best = (list: readonly T[], v: (a: T) => number) => list.reduce<T | undefined>((m, a) => (v(a) > 0 && (!m || v(a) > v(m)) ? a : m), undefined);
  return {
    longest: best(acts, (a) => a.distance),
    mostClimb: best(acts, (a) => a.gain),
    longestTime: best(acts, (a) => a.movingTime),
    fastest: best(acts.filter((a) => a.distance > 500), (a) => a.averageSpeed ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Reminder calendar.

export interface ReminderDays {
  /** 1 = Sunday to 7 = Saturday; empty means every day. */
  days: readonly number[];
  /** Extra single days (YYYY-MM-DD) with a reminder, even when their weekday is off. */
  extraDates?: readonly string[];
  /** Single days (YYYY-MM-DD) skipped, even when their weekday is on. */
  skipDates?: readonly string[];
}

/** Whether the reminder comes on a day. A skipped day wins over an extra day. */
export function reminderOn(day: string, r: ReminderDays): boolean {
  if (r.skipDates?.includes(day)) return false;
  if (r.extraDates?.includes(day)) return true;
  return r.days.length === 0 || r.days.includes(weekdayOf(day) + 1);
}

/** Flips one day in the calendar: a day that would remind is skipped, and one that wouldn't gets an extra reminder. */
export function toggleReminderDay(day: string, r: ReminderDays): { extraDates: string[]; skipDates: string[] } {
  const extra = (r.extraDates ?? []).filter((d) => d !== day);
  const skip = (r.skipDates ?? []).filter((d) => d !== day);
  const weekdayOn = r.days.length === 0 || r.days.includes(weekdayOf(day) + 1);
  if (reminderOn(day, r)) {
    if (weekdayOn) skip.push(day);
  } else if (!weekdayOn) extra.push(day);
  return { extraDates: extra.sort(), skipDates: skip.sort() };
}

/** Drops calendar days that have passed, so the lists stay short. */
export function pruneReminderDates(r: ReminderDays, today: string): { extraDates: string[]; skipDates: string[] } {
  return { extraDates: (r.extraDates ?? []).filter((d) => d >= today), skipDates: (r.skipDates ?? []).filter((d) => d >= today) };
}

/** The weeks of a month for a calendar grid, Monday first; days outside the month are null. */
export function monthGrid(month: string): Array<Array<string | null>> {
  const first = `${month.slice(0, 7)}-01`;
  const lead = (weekdayOf(first) + 6) % 7;
  const weeks: Array<Array<string | null>> = [];
  let week: Array<string | null> = new Array<string | null>(lead).fill(null);
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = addDays(d, 1)) {
    week.push(d);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push([...week, ...new Array<string | null>(7 - week.length).fill(null)]);
  return weeks;
}
