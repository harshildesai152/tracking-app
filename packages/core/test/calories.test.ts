import { describe, expect, it } from 'vitest';
import { cadence, caloriesBurned, countsSteps } from '../src/calories';

const hour = 3_600_000;

describe('caloriesBurned', () => {
  it('gives a normal figure for an hour of brisk walking', () => {
    const c = caloriesBurned({ sport: 'walking', distance: 5000, movingTime: hour, gain: 0 }, 70)!;
    expect(c.kcal).toBeGreaterThan(220);
    expect(c.kcal).toBeLessThan(290);
    expect(c.defaultWeight).toBe(false);
  });

  it('burns more going uphill and for a heavier person', () => {
    const flat = caloriesBurned({ sport: 'hiking', distance: 5000, movingTime: hour, gain: 0 }, 70)!.kcal;
    const hill = caloriesBurned({ sport: 'hiking', distance: 5000, movingTime: hour, gain: 400 }, 70)!.kcal;
    const heavy = caloriesBurned({ sport: 'hiking', distance: 5000, movingTime: hour, gain: 0 }, 90)!.kcal;
    expect(hill).toBeGreaterThan(flat * 1.5);
    expect(heavy).toBeGreaterThan(flat);
  });

  it('uses the running equation for a run', () => {
    const c = caloriesBurned({ sport: 'running', distance: 10_000, movingTime: hour, gain: 0 }, 70)!;
    expect(c.kcal).toBeGreaterThan(650);
    expect(c.kcal).toBeLessThan(850);
  });

  it('uses the riding speed on a bike', () => {
    const easy = caloriesBurned({ sport: 'road-cycling', distance: 15_000, movingTime: hour, gain: 0 }, 70)!.kcal;
    const fast = caloriesBurned({ sport: 'road-cycling', distance: 28_000, movingTime: hour, gain: 0 }, 70)!.kcal;
    expect(easy).toBe(280);
    expect(fast).toBeGreaterThan(easy * 2);
  });

  it('says when it used the default weight', () => {
    expect(caloriesBurned({ sport: 'walking', distance: 2000, movingTime: hour / 3, gain: 0 }, null)!.defaultWeight).toBe(true);
  });

  it('gives nothing for driving or a tiny recording', () => {
    expect(caloriesBurned({ sport: 'car', distance: 5000, movingTime: hour, gain: 0 }, 70)).toBeNull();
    expect(caloriesBurned({ sport: 'walking', distance: 10, movingTime: 10_000, gain: 0 }, 70)).toBeNull();
  });
});

describe('steps', () => {
  it('counts steps on foot only', () => {
    expect(countsSteps('walking')).toBe(true);
    expect(countsSteps('road-cycling')).toBe(false);
    expect(countsSteps('two-wheeler')).toBe(false);
  });
  it('works out steps per minute', () => {
    expect(cadence(1100, 10 * 60_000)).toBe(110);
    expect(cadence(null, 10 * 60_000)).toBeNull();
  });
});
