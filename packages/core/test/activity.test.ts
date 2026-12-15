import { describe, expect, it } from 'vitest';
import { activitySeries, bestEfforts, computeSplits, cumulativeClimb, groupSplits, sampleAt, splitGroupSize, thinSamples } from '../src/activity';
import { gainLoss, smoothElevations } from '../src/elevation';
import { destination } from '../src/geo';
import { computeTrackStats } from '../src/stats';
import type { TrackPoint } from '../src/types';
import { ORIGIN, walk } from './helpers';

/** Deterministic pseudo-random numbers with a roughly normal spread. */
function noise(seed: number) {
  let s = seed;
  const u = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return (sd: number) => (u() + u() + u() + u() + u() + u() - 3) * sd * 1.41;
}

describe('climb hysteresis', () => {
  it('counts the whole climb once the threshold is passed', () => {
    // 0 -> 40 -> 0: every metre of the climb and the descent counts.
    const eles = [0, 2, 4, 6, 8, 10, 15, 20, 25, 30, 35, 40, 35, 30, 20, 10, 0];
    expect(gainLoss(eles, 10)).toEqual({ gain: 40, loss: 40 });
  });

  it('ignores bumps smaller than the threshold', () => {
    expect(gainLoss([100, 104, 100, 106, 101, 105, 100], 10)).toEqual({ gain: 0, loss: 0 });
  });
});

describe('GPS altitude', () => {
  it('a flat two-hour walk with noisy GPS altitude shows almost no climb', () => {
    const n = noise(11);
    const pts: TrackPoint[] = walk(ORIGIN, [[90, 7200]], 5).map((p, i) => ({ ...p, time: i * 5000, ele: 500 + n(4) }));
    const raw = gainLoss(pts.map((p) => p.ele!), 0.01).gain;
    const s = computeTrackStats([pts], { elevationSource: 'gps' });
    expect(raw).toBeGreaterThan(1000);
    expect(s.elevationGain).toBeLessThan(25);
  });

  it('a 300 m climb with noisy GPS altitude comes out close to 300 m', () => {
    const n = noise(5);
    const pts: TrackPoint[] = walk(ORIGIN, [[0, 3000]], 5).map((p, i) => ({ ...p, time: i * 4000, ele: 1000 + i * 0.5 + n(4) }));
    const s = computeTrackStats([pts], { elevationSource: 'gps' });
    expect(s.elevationGain).toBeGreaterThan(280);
    expect(s.elevationGain).toBeLessThan(320);
    // Highest and lowest come from the cleaned altitude, not single spikes.
    expect(s.maxElevation!).toBeLessThan(1310);
  });

  it('smoothing keeps points without elevation empty', () => {
    const pts: TrackPoint[] = [{ ...ORIGIN, time: 0, ele: 10 }, { ...ORIGIN, time: 1000 }, { ...ORIGIN, time: 2000, ele: 12 }];
    const out = smoothElevations(pts, 'gps');
    expect(out[1]).toBeUndefined();
    expect(out[0]).toBeDefined();
  });
});

describe('moving time', () => {
  it('a GPS gap while still moving counts, a long stop does not', () => {
    const a = { ...ORIGIN, time: 0 };
    // Tunnel: 3 km in 3 minutes with no fixes in between.
    const b = { ...destination(a, 90, 3000), time: 180_000 };
    expect(computeTrackStats([[a, b]]).movingTime).toBe(180_000);
    // A 10 minute stop that ends 10 m away.
    const c = { ...destination(a, 90, 10), time: 600_000 };
    expect(computeTrackStats([[a, c]]).movingTime).toBe(0);
  });
});

describe('activity series', () => {
  const t0 = 1_700_000_000_000;
  // 2 km at 2.5 m/s (6:40 per km), pause, then 1 km at 2 m/s (8:20 per km).
  const seg1 = walk(ORIGIN, [[90, 2000]], 10).map((p, i) => ({ ...p, time: t0 + i * 4000, ele: 100 + i * 0.05 }));
  const seg2 = walk(seg1[seg1.length - 1]!, [[90, 1000]], 10).map((p, i) => ({ ...p, time: t0 + 3_600_000 + i * 5000, ele: 110 }));

  it('timer time leaves out the pause and distance does not jump', () => {
    const s = activitySeries([seg1, seg2]);
    const last = s[s.length - 1]!;
    expect(last.d).toBeCloseTo(3000, 0);
    expect(last.t).toBe(800_000 + 500_000);
    expect(s[50]!.speed).toBeCloseTo(2.5, 1);
    expect(s[s.length - 50]!.speed).toBeCloseTo(2, 1);
    expect(s[100]!.grade).toBeCloseTo(0.5, 1);
  });

  it('splits per kilometre with moving pace and elevation change', () => {
    const sp = computeSplits([seg1, seg2]);
    expect(sp).toHaveLength(3);
    expect(sp[0]!.distance).toBeCloseTo(1000, 3);
    expect(sp[0]!.movingTime).toBeCloseTo(400_000, -2);
    expect(sp[0]!.elevationChange!).toBeCloseTo(5, 0);
    expect(sp[2]!.movingTime).toBeCloseTo(500_000, -2);
  });

  it('a short last split is kept with its own length', () => {
    const line = walk(ORIGIN, [[0, 1500]], 10).map((p, i) => ({ ...p, time: i * 5000 }));
    const sp = computeSplits([line]);
    expect(sp).toHaveLength(2);
    expect(sp[1]!.distance).toBeCloseTo(500, 0);
  });

  it('groups splits into bigger rows for long trips', () => {
    expect(splitGroupSize(12)).toBe(1);
    expect(splitGroupSize(42)).toBe(5);
    expect(splitGroupSize(165)).toBe(10);
    const line = walk(ORIGIN, [[0, 2500]], 10).map((p, i) => ({ ...p, time: i * 5000 }));
    const sp = computeSplits([line]);
    const g = groupSplits(sp, 2);
    expect(g).toHaveLength(2);
    expect(g[0]!.index).toBe(1);
    expect(g[0]!.distance).toBeCloseTo(2000, 0);
    expect(g[0]!.movingTime).toBeCloseTo(sp[0]!.movingTime + sp[1]!.movingTime, 3);
    expect(g[1]!.distance).toBeCloseTo(500, 0);
    expect(groupSplits(sp, 1)).toEqual(sp);
  });

  it('finds the fastest kilometre', () => {
    const s = activitySeries([seg1, seg2]);
    const [km] = bestEfforts(s, [1000]);
    expect(km!.time).toBeCloseTo(400_000, -3);
    expect(bestEfforts(s, [5000])).toHaveLength(0);
  });

  it('climb so far grows along a climb', () => {
    const line = walk(ORIGIN, [[0, 1000]], 10).map((p, i) => ({ ...p, time: i * 5000, ele: 100 + i }));
    const s = activitySeries([line], { elevationSource: 'map' });
    const c = cumulativeClimb(s, 5);
    expect(c[c.length - 1]).toBeCloseTo(100, 0);
    expect(c[50]).toBeCloseTo(50, 0);
  });

  it('finds the nearest sample and thins for drawing', () => {
    const s = activitySeries([seg1]);
    expect(s[sampleAt(s, 1000, 'd')]!.d).toBeCloseTo(1000, 0);
    const thin = thinSamples(s, 50);
    expect(thin).toHaveLength(50);
    expect(thin[49]!.index).toBe(s.length - 1);
  });
});
