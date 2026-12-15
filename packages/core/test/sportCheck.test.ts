import { describe, expect, it } from 'vitest';
import { caloriesBurned } from '../src/calories';
import { cleanSegment, splitAtGaps } from '../src/clean';
import { destination, haversine } from '../src/geo';
import { ActivityRecorder } from '../src/recorder';
import { checkSport, recentMovement } from '../src/sportCheck';
import { fixFilterFor } from '../src/stats';
import type { TrackPoint } from '../src/types';

const START = { lat: 21.5, lon: 73.0 };

/** Fixes every `every` ms at `speed` m/s heading `bearing`. */
function line(n: number, speed: number, every = 1000, bearing = 0, accuracy = 10): TrackPoint[] {
  const out: TrackPoint[] = [];
  let cur = START;
  for (let i = 0; i < n; i++) {
    out.push({ ...cur, time: i * every, accuracy, speed });
    cur = destination(cur, bearing, (speed * every) / 1000);
  }
  return out;
}

describe('checking the activity type', () => {
  it('says walking at train speed with almost no steps is a vehicle, train first', () => {
    const s = checkSport({ sport: 'walking', distance: 118_000, movingTime: 109 * 60_000, steps: 15 });
    expect(s?.kind).toBe('vehicle');
    expect(s?.suggest[0]).toBe('transit');
    expect(s?.suggest).not.toContain('walking');
  });
  it('puts car first at town speeds', () => {
    expect(checkSport({ sport: 'hiking', distance: 10_000, movingTime: 15 * 60_000 })?.suggest[0]).toBe('car');
  });
  it('leaves a normal walk, run, ride and drive alone', () => {
    expect(checkSport({ sport: 'walking', distance: 5000, movingTime: 60 * 60_000, steps: 6500 })).toBeNull();
    expect(checkSport({ sport: 'running', distance: 10_000, movingTime: 55 * 60_000 })).toBeNull();
    expect(checkSport({ sport: 'road-cycling', distance: 30_000, movingTime: 60 * 60_000 })).toBeNull();
    expect(checkSport({ sport: 'car', distance: 20_000, movingTime: 30 * 60_000, maxSpeed: 20 })).toBeNull();
  });
  it('suggests running for a fast walk with steps, and walking for a very slow run', () => {
    expect(checkSport({ sport: 'walking', distance: 5000, movingTime: 22 * 60_000, steps: 5000 })?.suggest[0]).toBe('running');
    expect(checkSport({ sport: 'running', distance: 2000, movingTime: 30 * 60_000 })?.suggest[0]).toBe('walking');
  });
  it('suggests walking for a slow car recording with a walking top speed', () => {
    expect(checkSport({ sport: 'car', distance: 2000, movingTime: 25 * 60_000, maxSpeed: 2 })?.kind).toBe('on-foot');
  });
  it('waits for enough distance and time', () => {
    expect(checkSport({ sport: 'walking', distance: 900, movingTime: 60_000 })).toBeNull();
  });
  it('measures only the recent stretch', () => {
    const walk = line(600, 1.4); // 10 minutes
    const fast = line(300, 33, 1000).map((p) => ({ ...p, time: (p.time as number) + 600_000, lat: p.lat + 0.01 }));
    const r = recentMovement([[...walk, ...fast]], 5 * 60_000);
    expect(r.time).toBeLessThanOrEqual(300_000);
    expect(r.distance / (r.time / 1000)).toBeGreaterThan(25);
  });
});

describe('fixes for a wrong type', () => {
  it('gives no calories for walking at train speed', () => {
    expect(caloriesBurned({ sport: 'walking', distance: 118_000, movingTime: 109 * 60_000, gain: 87 }, 70)).toBeNull();
    expect(caloriesBurned({ sport: 'walking', distance: 5000, movingTime: 60 * 60_000, gain: 0 }, 70)).not.toBeNull();
  });
  it('carries the whole recording over to a new type', () => {
    const r = new ActivityRecorder('walking', fixFilterFor('walking'));
    r.start(0);
    for (const p of line(120, 33)) r.addFix(p);
    const before = r.snapshot(120_000);
    const t = r.withSport('transit', fixFilterFor('transit'));
    const after = t.snapshot(120_000);
    expect(after.sport).toBe('transit');
    expect(after.status).toBe('recording');
    expect(after.elapsed).toBe(before.elapsed);
    expect(after.stats.distance).toBeGreaterThan(before.stats.distance * 0.9);
    t.pause(130_000);
    expect(t.snapshot(140_000).elapsed).toBe(130_000);
  });
});

describe('the train trip line', () => {
  it('drops an old position handed over late that drew a line back and across again', () => {
    const pts = line(10, 33, 20_000);
    // The 6th fix lands 400 m behind the 5th.
    const back = { ...destination(pts[4]!, 180, 400), time: (pts[4]!.time as number) + 10_000, accuracy: 20, speed: 33 };
    const raw = [...pts.slice(0, 5), back, ...pts.slice(5)];
    const out = cleanSegment(raw, fixFilterFor('walking'));
    expect(out).not.toContainEqual(back);
    // Never goes south again.
    for (let i = 1; i < out.length; i++) expect(out[i]!.lat).toBeGreaterThan(out[i - 1]!.lat);
    expect(out.length).toBeGreaterThanOrEqual(9);
  });
  it('keeps a real turn-around on foot', () => {
    const there = line(120, 1.4);
    const last = there[there.length - 1]!;
    const backAgain = line(120, 1.4, 1000, 180).map((p, i) => ({ ...p, lat: p.lat - START.lat + last.lat, lon: p.lon - START.lon + last.lon, time: 121_000 + i * 1000 }));
    const out = cleanSegment([...there, ...backAgain], fixFilterFor('walking'));
    const total = out.slice(1).reduce((s, p, i) => s + haversine(out[i]!, p), 0);
    expect(total).toBeGreaterThan(300);
  });
  it('draws a short break at steady train speed solid, and a long one dashed', () => {
    const pts = line(10, 33, 25_000);
    expect(splitAtGaps(pts).gaps.length).toBe(0);
    const long = line(3, 33, 120_000);
    expect(splitAtGaps(long).gaps.length).toBe(2);
    // A walk with a jump is still a gap.
    const jump: TrackPoint[] = [{ ...START, time: 0, speed: 1.4 }, { ...destination(START, 0, 500), time: 30_000, speed: 1.4 }];
    expect(splitAtGaps(jump).gaps.length).toBe(1);
  });
});
