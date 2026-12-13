import { describe, expect, it } from 'vitest';
import { estimateDifficulty, estimateDuration } from '../src/effort';
import { decodeTerrarium, gainLoss, summarizeElevation } from '../src/elevation';
import { acceptFix, computeTrackStats, fixFilterFor, movingThresholdFor } from '../src/stats';
import { destination } from '../src/geo';
import { ActivityRecorder } from '../src/recorder';
import { countTiles, latToTileY, lonToTileX, splitRegion, tileBounds } from '../src/tiles';
import { formatClock, formatDistance, formatDuration, formatPace, formatSpeed } from '../src/units';
import { ORIGIN, walk } from './helpers';

describe('elevation', () => {
  it('ignores noise below the threshold', () => {
    expect(gainLoss([100, 101, 100, 102, 100, 101], 3)).toEqual({ gain: 0, loss: 0 });
    expect(gainLoss([100, 110, 105, 120, 90], 3)).toEqual({ gain: 25, loss: 35 });
  });

  it('summarizes a climb', () => {
    const pts = walk(ORIGIN, [[0, 1000]], 100).map((p, i) => ({ ...p, ele: 1000 + i * 10 }));
    const s = summarizeElevation(pts);
    expect(s.gain).toBe(100);
    expect(s.max).toBe(1100);
    expect(s.uphillDistance).toBeCloseTo(1000, 0);
  });

  it('decodes terrarium pixels', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(131, 232, 128)).toBe(1000.5);
  });
});

describe('track stats', () => {
  it('computes distance, moving time and speeds over segments with a pause', () => {
    const t0 = Date.UTC(2026, 4, 1, 7);
    const seg1 = walk(ORIGIN, [[90, 1000]], 10).map((p, i) => ({ ...p, time: t0 + i * 10_000 })); // 1 m/s
    const seg2Start = seg1[seg1.length - 1]!;
    const seg2 = walk(seg2Start, [[90, 500]], 10).map((p, i) => ({ ...p, time: t0 + 3_600_000 + i * 5_000 })); // 2 m/s
    const s = computeTrackStats([seg1, seg2]);
    expect(s.distance).toBeCloseTo(1500, 0);
    expect(s.movingTime).toBe(1_000_000 + 250_000);
    expect(s.averageSpeed).toBeCloseTo(1.2, 2);
    expect(s.maxSpeed).toBeCloseTo(2, 2);
    expect(s.duration).toBe(3_600_000 + 250_000);
  });

  it('a single GPS spike does not set the max speed', () => {
    const t0 = 0;
    const pts = walk(ORIGIN, [[90, 100]], 10).map((p, i) => ({ ...p, time: t0 + i * 10_000 }));
    pts[5] = { ...pts[5]!, lat: pts[5]!.lat + 0.01 };
    expect(computeTrackStats([pts]).maxSpeed).toBeLessThan(5);
  });

  it('filters inaccurate, duplicate and impossible fixes', () => {
    const a = { lat: 46.5, lon: 7.9, time: 0 };
    expect(acceptFix(undefined, { ...a, accuracy: 80 })).toBe(false);
    expect(acceptFix(a, { lat: 46.50001, lon: 7.9, time: 1000 })).toBe(false);
    expect(acceptFix(a, { lat: 46.6, lon: 7.9, time: 1000 })).toBe(false);
    expect(acceptFix(a, { lat: 46.5001, lon: 7.9, time: 5000 })).toBe(true);
  });

  it('ignores GPS wander while standing still', () => {
    const home = { lat: 46.5, lon: 7.9, time: 0, accuracy: 20 };
    // 15 m away but inside the 20 m accuracy radius: noise.
    expect(acceptFix(home, { ...destination(home, 45, 15), time: 5000, accuracy: 20 })).toBe(false);
    // 30 m away but the phone reports it is not moving: noise.
    expect(acceptFix(home, { ...destination(home, 45, 30), time: 5000, accuracy: 20, speed: 0 })).toBe(false);
    // 30 m away while moving at walking pace: a real move.
    expect(acceptFix(home, { ...destination(home, 45, 30), time: 20000, accuracy: 20, speed: 1.4 })).toBe(true);
    // Good accuracy outdoors: small steps are kept.
    const out = { ...home, accuracy: 4 };
    expect(acceptFix(out, { ...destination(out, 90, 6), time: 4000, accuracy: 4, speed: 1.4 })).toBe(true);
  });

  it('keeps every small step while the phone reports a moving speed, so turns keep their shape', () => {
    const f = fixFilterFor('two-wheeler');
    const a = { lat: 21.2, lon: 72.8, time: 0, accuracy: 25 };
    // 6 m on, well inside the 25 m accuracy radius, but riding at 5 m/s: a real step round a corner.
    expect(acceptFix(a, { ...destination(a, 90, 6), time: 1200, accuracy: 25, speed: 5 }, f)).toBe(true);
    // The same step while the phone says it is standing still is noise.
    expect(acceptFix(a, { ...destination(a, 90, 6), time: 1200, accuracy: 25, speed: 0.2 }, f)).toBe(false);
    // Too small a step is still skipped, and a 45 m accuracy fix is allowed for vehicles.
    expect(acceptFix(a, { ...destination(a, 90, 2), time: 1000, accuracy: 45, speed: 5 }, f)).toBe(false);
    expect(acceptFix(undefined, { ...a, accuracy: 45 }, f)).toBe(true);
  });

  it('counts waiting in traffic as stopped time for vehicles', () => {
    const start = { lat: 21.2, lon: 72.8 };
    const seg = [];
    let p = start;
    let t = 0;
    for (let i = 0; i < 60; i++) {
      p = destination(p, 90, 8);
      t += 1000;
      seg.push({ ...p, time: t, speed: 8 });
    }
    // Two minutes creeping 1 m every 10 s at a signal.
    for (let i = 0; i < 12; i++) {
      p = destination(p, 90, 1);
      t += 10_000;
      seg.push({ ...p, time: t, speed: 0.1 });
    }
    const s = computeTrackStats([seg], { movingSpeedThreshold: movingThresholdFor('car') });
    expect(s.movingTime).toBeLessThan(70_000);
    expect(s.duration).toBeGreaterThan(170_000);
    expect(s.averageSpeed).toBeGreaterThan(7);
  });

  it('a recording made while sitting still stays near zero distance', () => {
    const home = { lat: 46.5, lon: 7.9 };
    const rec = new ActivityRecorder('walking');
    rec.start(0);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 1; i <= 300; i++) {
      const p = destination(home, rand() * 360, rand() * 25);
      rec.addFix({ ...p, time: i * 1000, accuracy: 15 + rand() * 15, speed: rand() * 0.3 });
    }
    expect(rec.snapshot().stats.distance).toBeLessThan(60);
  });
});

describe('effort', () => {
  it('estimates hiking time with Naismith-style climbing', () => {
    expect(estimateDuration('hiking', 12_000, 600, 0)).toBe(4 * 3_600_000);
    expect(estimateDuration('road-cycling', 44_000, 0, 500)).toBe(2 * 3_600_000);
  });

  it('grades difficulty and lets technical terrain raise it', () => {
    expect(estimateDifficulty('hiking', 5000, 100)).toBe('easy');
    expect(estimateDifficulty('hiking', 15_000, 900)).toBe('difficult');
    expect(estimateDifficulty('road-cycling', 40_000, 300)).toBe('moderate');
    expect(estimateDifficulty('walking', 3000, 50, 2)).toBe('difficult');
  });
});

describe('tiles', () => {
  it('computes tile coordinates', () => {
    expect(lonToTileX(0, 1)).toBe(1);
    expect(latToTileY(0, 1)).toBe(1);
    expect(lonToTileX(7.9, 14)).toBe(8551);
    const b = tileBounds({ z: 14, x: 8551, y: 5815 });
    expect(b.west).toBeLessThan(7.9);
    expect(b.east).toBeGreaterThan(7.9);
  });

  it('splits a region to respect a per-download tile limit', () => {
    const bbox = { west: 7.6, south: 46.3, east: 8.2, north: 46.8 };
    const total = countTiles(bbox, 8, 16);
    expect(total).toBeGreaterThan(3000);
    const parts = splitRegion(bbox, 8, 16, 3000);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(countTiles(p, 8, 16)).toBeLessThanOrEqual(3000);
  });
});

describe('units', () => {
  it('formats values for display', () => {
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(12_345)).toBe('12 km');
    expect(formatDistance(1609.344, 'imperial')).toBe('1.0 mi');
    expect(formatDuration(125 * 60_000)).toBe('2 h 05 min');
    expect(formatClock(3_729_000)).toBe('1:02:09');
    expect(formatSpeed(10)).toBe('36.0 km/h');
    expect(formatPace(1000 / 300)).toBe('5:00 /km');
  });
});
