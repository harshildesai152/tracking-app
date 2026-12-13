import { describe, expect, it } from 'vitest';
import { addDays, CHALLENGES, challengeProgress, dailyTotals, dayKey, goalDays, hourHistogram, monthlyBuckets, sportShares, streaks, weeklyBuckets, type ActivityFact } from '../src/insights';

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
