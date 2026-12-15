import { describe, expect, it } from 'vitest';
import {
  type ActivityFact,
  addDays,
  CHALLENGES,
  challengeProgress,
  cumulativeDistance,
  dailySteps,
  dailyTotals,
  dayKey,
  distanceHistogram,
  goalDays,
  hourHistogram,
  inRange,
  mergeDaySteps,
  monthGrid,
  monthlyBuckets,
  presetRange,
  previousRange,
  pruneReminderDates,
  rangeBuckets,
  recordsOf,
  reminderOn,
  STEP_GOAL_DEFAULT,
  sportShares,
  stepGoalDays,
  stepGoalFrom,
  stepsOf,
  streaks,
  timeOfDaySplit,
  toggleReminderDay,
  unitFor,
  weeklyBuckets,
} from '../src/insights';

const IST = 330;
const at = (day: string, hour: number) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00+05:30`);
const walk = (day: string, minutes: number, hour = 7): ActivityFact => ({ startedAt: at(day, hour), sport: 'walking', distance: minutes * 80, movingTime: minutes * 60_000, gain: 5 });

describe('days', () => {
  it('uses the local day, not UTC', () => {
    expect(dayKey(Date.parse('2026-12-13T20:00:00Z'), IST)).toBe('2026-12-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('adds up each day', () => {
    const t = dailyTotals([walk('2026-12-10', 20), walk('2026-12-10', 15, 18)], IST);
    expect(t.get('2026-12-10')).toMatchObject({ count: 2, time: 35 * 60_000 });
  });
});

describe('streaks', () => {
  const goal = { kind: 'time' as const, value: 30 * 60_000, sports: [] };
  it('counts days in a row, kept alive until today ends', () => {
    const acts = ['2026-12-10', '2026-12-11', '2026-12-12'].map((d) => walk(d, 35));
    const met = goalDays(acts, goal, IST);
    expect(streaks(met, '2026-12-13')).toEqual({ current: 3, best: 3, todayDone: false });
    expect(streaks(met, '2026-12-14').current).toBe(0);
  });
  it('skips days below the goal and keeps the best run', () => {
    const acts = [walk('2026-12-01', 40), walk('2026-12-02', 40), walk('2026-12-03', 40), walk('2026-12-04', 10), walk('2026-12-05', 40)];
    expect(streaks(goalDays(acts, goal, IST), '2026-12-05')).toEqual({ current: 1, best: 3, todayDone: true });
  });
});

describe('challenges', () => {
  it('tracks a walking streak from the day it was joined', () => {
    const def = CHALLENGES.find((c) => c.id === 'walk-7')!;
    const acts = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map((d) => walk(d, 31));
    const p = challengeProgress(def, '2026-12-10', acts, IST, '2026-12-12');
    expect(p).toMatchObject({ value: 3, target: 7, done: false, daysLeft: 5, missed: false });
  });
  it('adds distance inside the window and marks a missed one', () => {
    const def = CHALLENGES.find((c) => c.id === 'km-50')!;
    const p = challengeProgress(def, '2026-10-01', [walk('2026-10-05', 60)], IST, '2026-12-13');
    expect(p.value).toBe(4800);
    expect(p.missed).toBe(true);
  });
});

describe('analytics', () => {
  it('buckets weeks from Monday and months', () => {
    const acts = [walk('2026-12-07', 10), walk('2026-12-13', 10), walk('2026-11-30', 10)];
    const w = weeklyBuckets(acts, IST, '2026-12-13', 2);
    expect(w.map((b) => [b.start, b.count])).toEqual([
      ['2026-11-30', 1],
      ['2026-12-07', 2],
    ]);
    const m = monthlyBuckets(acts, IST, '2026-12-13', 2);
    expect(m.map((b) => [b.start, b.count])).toEqual([
      ['2026-11-01', 1],
      ['2026-12-01', 2],
    ]);
  });
  it('counts start hours and sports', () => {
    const acts = [walk('2026-12-07', 10, 7), walk('2026-12-08', 50, 7), { ...walk('2026-12-08', 90, 18), sport: 'road-cycling' as const }];
    expect(hourHistogram(acts, IST)[7]).toBe(2);
    expect(sportShares(acts).map((s) => s.sport)).toEqual(['road-cycling', 'walking']);
  });
});

describe('date ranges', () => {
  const day = (k: string, h = 8) => Date.parse(`${k}T${String(h).padStart(2, '0')}:00:00Z`);
  const act = (k: string, distance: number, extra: Partial<ActivityFact> = {}): ActivityFact => ({ startedAt: day(k), sport: 'walking', distance, movingTime: distance * 600, gain: 10, ...extra });

  it('makes presets ending today', () => {
    expect(presetRange('week', '2026-12-16')).toEqual({ from: '2026-12-14', to: '2026-12-16' });
    expect(presetRange('month', '2026-12-16')).toEqual({ from: '2026-12-01', to: '2026-12-16' });
    expect(presetRange('last30', '2026-12-16').from).toBe('2026-11-17');
    expect(presetRange('lastYear', '2026-12-16')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(presetRange('all', '2026-12-16', '2024-03-02').from).toBe('2024-03-02');
  });

  it('filters, compares and buckets by range', () => {
    const acts = [act('2026-12-01', 1000), act('2026-12-03', 2000), act('2026-11-20', 500)];
    const r = { from: '2026-12-01', to: '2026-12-07' };
    expect(inRange(acts, r, 0)).toHaveLength(2);
    expect(previousRange(r)).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(unitFor(r)).toBe('day');
    const b = rangeBuckets(acts, r, 0);
    expect(b).toHaveLength(7);
    expect(b[2]!.distance).toBe(2000);
    const w = rangeBuckets(acts, { from: '2026-11-01', to: '2026-12-07' }, 0, 'week');
    expect(w[0]!.start).toBe('2026-10-26');
    expect(w.reduce((s, x) => s + x.distance, 0)).toBe(3500);
    const m = rangeBuckets(acts, { from: '2026-01-01', to: '2026-12-31' }, 0, 'month');
    expect(m).toHaveLength(12);
    expect(m[11]!.count).toBe(2);
    expect(cumulativeDistance(acts, r, 0)).toEqual([1000, 1000, 3000, 3000, 3000, 3000, 3000]);
  });

  it('splits by time of day and length, and finds bests', () => {
    const acts = [act('2026-12-01', 1000), { ...act('2026-12-02', 6000, { averageSpeed: 3 }), startedAt: day('2026-12-02', 18) }, act('2026-12-03', 300, { averageSpeed: 9 })];
    expect(timeOfDaySplit(acts, 0)).toEqual([2, 0, 1, 0]);
    expect(distanceHistogram(acts, [1000, 5000])).toEqual([1, 1, 1]);
    const r = recordsOf(acts);
    expect(r.longest?.distance).toBe(6000);
    expect(r.fastest?.distance).toBe(6000);
  });
});

describe('reminder calendar', () => {
  it('turns single days on and off', () => {
    // 2026-12-14 is a Monday (2); Monday off.
    const base = { days: [1, 3, 4, 5, 6, 7] };
    expect(reminderOn('2026-12-14', base)).toBe(false);
    const added = toggleReminderDay('2026-12-14', base);
    expect(added).toEqual({ extraDates: ['2026-12-14'], skipDates: [] });
    expect(reminderOn('2026-12-14', { ...base, ...added })).toBe(true);
    const back = toggleReminderDay('2026-12-14', { ...base, ...added });
    expect(back).toEqual({ extraDates: [], skipDates: [] });
    const skipped = toggleReminderDay('2026-12-15', base);
    expect(skipped.skipDates).toEqual(['2026-12-15']);
    expect(reminderOn('2026-12-15', { ...base, ...skipped })).toBe(false);
    expect(pruneReminderDates({ days: [], extraDates: ['2026-12-01', '2026-12-20'], skipDates: ['2026-12-10'] }, '2026-12-14')).toEqual({ extraDates: ['2026-12-20'], skipDates: [] });
  });

  it('lays out a month Monday first', () => {
    const g = monthGrid('2026-12-01');
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
});

describe('daily step goal', () => {
  const stepWalk = (day: string, steps: number | null, metres = 0, hour = 7): ActivityFact => ({ startedAt: at(day, hour), sport: 'walking', distance: metres, movingTime: 60_000, gain: 0, steps });
  it('uses the step sensor count, and estimates from distance only when there is none', () => {
    expect(stepsOf(stepWalk('2026-12-10', 4321, 3000))).toEqual({ steps: 4321, estimated: false });
    expect(stepsOf(stepWalk('2026-12-10', null, 3000))).toEqual({ steps: 4000, estimated: true });
    expect(stepsOf({ ...stepWalk('2026-12-10', null, 5000), sport: 'road-cycling' })).toEqual({ steps: 0, estimated: false });
  });
  it('adds up each day and marks the days the goal was reached', () => {
    const steps = dailySteps([stepWalk('2026-12-10', 5000), stepWalk('2026-12-10', 3500, 0, 18), stepWalk('2026-12-11', 7999)], IST);
    expect(steps.get('2026-12-10')).toEqual({ steps: 8500, estimated: false });
    expect([...stepGoalDays(steps, 8000)]).toEqual(['2026-12-10']);
  });
  it('breaks the streak on a missed day but keeps today open until it ends', () => {
    const steps = dailySteps(['2026-12-10', '2026-12-11', '2026-12-13'].map((d) => stepWalk(d, 9000)), IST);
    const met = stepGoalDays(steps, 8000);
    expect(streaks(met, '2026-12-13')).toEqual({ current: 1, best: 2, todayDone: true });
    expect(streaks(met, '2026-12-14')).toEqual({ current: 1, best: 2, todayDone: false });
    expect(streaks(met, '2026-12-15').current).toBe(0);
  });
  it('takes the larger of the phone count and recorded walks for a day, never both', () => {
    const recorded = dailySteps([stepWalk('2026-12-10', 4000), stepWalk('2026-12-11', null, 3000)], IST);
    const merged = mergeDaySteps(recorded, { '2026-12-10': 9000.4, '2026-12-11': 1200, '2026-12-12': 500 });
    expect(merged.get('2026-12-10')).toEqual({ steps: 9000, estimated: false });
    expect(merged.get('2026-12-11')).toEqual({ steps: 4000, estimated: true });
    expect(merged.get('2026-12-12')).toEqual({ steps: 500, estimated: false });
  });
  it('turns an older plan into a step target', () => {
    expect(stepGoalFrom(null)).toBe(STEP_GOAL_DEFAULT);
    expect(stepGoalFrom({ kind: 'steps', value: 10_000 })).toBe(10_000);
    expect(stepGoalFrom({ kind: 'time', value: 30 * 60_000 })).toBe(3000);
    expect(stepGoalFrom({ kind: 'distance', value: 5000 })).toBe(6500);
    expect(stepGoalFrom({ kind: 'activities', value: 1 })).toBe(STEP_GOAL_DEFAULT);
    expect(stepGoalFrom({ kind: 'steps', value: 10 })).toBe(1000);
  });
});
