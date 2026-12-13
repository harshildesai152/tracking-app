import { describe, expect, it } from 'vitest';
import { cleanSegment, directionArrows, splitAtGaps } from '../src/clean';
import { destination, haversine } from '../src/geo';
import { ellipsoidToSeaLevel, geoidHeight } from '../src/geoid';
import { ActivityRecorder } from '../src/recorder';
import { computeTrackStats, deviceMaxSpeed, fixFilterFor } from '../src/stats';
import type { TrackPoint } from '../src/types';

const HOME = { lat: 21.2, lon: 72.83 };
const bike = fixFilterFor('two-wheeler');

/** A ride at `speed` m/s along legs of [bearing, metres], one fix a second. */
function ride(start: { lat: number; lon: number }, legs: Array<[number, number]>, speed: number, accuracy: number, t0 = 0): TrackPoint[] {
  const out: TrackPoint[] = [{ ...start, time: t0, accuracy, speed }];
  let cur = start;
  let t = t0;
  for (const [b, dist] of legs) {
    for (let d = speed; d <= dist + 1e-9; d += speed) {
      cur = destination(cur, b, speed);
      t += 1000;
      out.push({ ...cur, time: t, accuracy, speed, heading: b });
    }
  }
  return out;
}

const length = (pts: readonly TrackPoint[]) => pts.slice(1).reduce((s, p, i) => s + haversine(pts[i]!, p), 0);

describe('cleaning a recorded line', () => {
  it('keeps the shape of small turns while moving, even with 30 m accuracy', () => {
    // Three short lanes with right-angle turns, 20 km/h.
    const raw = ride(HOME, [[0, 60], [90, 40], [0, 60], [270, 40]], 5.5, 30);
    const line = cleanSegment(raw, bike);
    // Before, a fix was only kept every 30 m (the accuracy radius), cutting the corners.
    expect(line.length).toBeGreaterThan(raw.length * 0.8);
    expect(length(line)).toBeGreaterThan(180);
  });

  it('uses rougher fixes under a flyover for vehicles and bridges a stretch with no good fix', () => {
    const raw = ride(HOME, [[45, 600]], 8, 12);
    // 40 s of 45 m fixes, then 25 s of 80 m fixes in the middle.
    for (let i = 20; i < 60; i++) raw[i] = { ...raw[i]!, accuracy: 45 };
    for (let i = 60; i < 85; i++) raw[i] = { ...raw[i]!, accuracy: 80 };
    const line = cleanSegment(raw, bike);
    // No step longer than about 3 s of riding: the line follows the road, not a straight jump.
    let longest = 0;
    for (let i = 1; i < line.length; i++) longest = Math.max(longest, haversine(line[i - 1]!, line[i]!));
    expect(longest).toBeLessThan(30);
  });

  it('drops Wi-Fi positions and jumps after arriving home', () => {
    const raw = ride(HOME, [[0, 300]], 6, 8);
    const home = raw[raw.length - 1]!;
    let t = home.time!;
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 120; i++) {
      t += 2000;
      if (i % 7 === 3) {
        // A Wi-Fi fix 150 to 250 m away, without a speed of its own.
        raw.push({ ...destination(home, rand() * 360, 150 + rand() * 100), time: t, accuracy: 30 });
      } else if (i % 11 === 5) {
        // A reflected GPS fix far away that still says "not moving".
        raw.push({ ...destination(home, rand() * 360, 180), time: t, accuracy: 25, speed: 0 });
      } else {
        raw.push({ ...destination(home, rand() * 360, rand() * 12), time: t, accuracy: 15, speed: rand() * 0.3 });
      }
    }
    const line = cleanSegment(raw, bike);
    const end = line[line.length - 1]!;
    expect(haversine(end, home)).toBeLessThan(20);
    for (const p of line) expect(haversine(p, home)).toBeLessThan(320);
    const stats = computeTrackStats([line]);
    expect(stats.distance).toBeLessThan(340);
    // The time at home is kept as standing still, not lost.
    expect(end.time).toBe(t);
    expect(stats.duration).toBeGreaterThan(240_000);
    expect(stats.movingTime).toBeLessThan(70_000);
  });

  it('folds the wander at a traffic light into one stop', () => {
    const a = ride(HOME, [[90, 200]], 6, 10);
    const light = a[a.length - 1]!;
    const stay: TrackPoint[] = [];
    for (let i = 1; i <= 40; i++) stay.push({ ...destination(light, i * 47, 3 + (i % 4) * 3), time: light.time! + i * 1000, accuracy: 10, speed: 0.1 });
    const b = ride(stay[stay.length - 1]!, [[90, 200]], 6, 10, stay[stay.length - 1]!.time!);
    const line = cleanSegment([...a, ...stay, ...b.slice(1)], bike);
    const s = computeTrackStats([line]);
    expect(s.distance).toBeGreaterThan(390);
    expect(s.distance).toBeLessThan(420);
    expect(s.movingTime).toBeLessThan(75_000);
    expect(s.duration).toBeGreaterThan(105_000);
  });

  it('marks long GPS gaps so they are drawn dashed', () => {
    const a = ride(HOME, [[0, 100]], 5, 8);
    const last = a[a.length - 1]!;
    const b = ride(destination(last, 90, 400), [[90, 100]], 5, 8, last.time! + 90_000);
    const { parts, gaps } = splitAtGaps([...a, ...b]);
    expect(gaps).toHaveLength(1);
    expect(parts).toHaveLength(2);
    expect(gaps[0]!.duration).toBe(90_000);
  });

  it('the recorder keeps every usable fix and measures the cleaned line', () => {
    const rec = new ActivityRecorder('two-wheeler', bike);
    rec.start(0);
    const raw = ride(HOME, [[0, 100], [90, 100]], 5, 40, 1000);
    for (const p of raw) rec.addFix(p);
    rec.addFix({ ...HOME, time: 999_999, accuracy: 500 });
    const snap = rec.snapshot(300_000);
    expect(snap.stats.distance).toBeGreaterThan(180);
    expect(snap.segments[0]!.length).toBeGreaterThan(30);
  });
});

describe('speeds', () => {
  it('max speed uses the phone speed but ignores one odd reading', () => {
    const raw = ride(HOME, [[0, 800]], 8.9, 8);
    raw[40] = { ...raw[40]!, speed: 30 };
    const max = deviceMaxSpeed(raw)!;
    expect(max).toBeGreaterThan(8.5);
    expect(max).toBeLessThan(9.5);
  });
});

describe('heights', () => {
  it('turns Android ellipsoid heights into heights above sea level', () => {
    // EGM96 is about 55 to 60 m below the ellipsoid around Surat and about 48 m above it in Zurich.
    expect(geoidHeight(21.2, 72.83)).toBeLessThan(-50);
    expect(geoidHeight(21.2, 72.83)).toBeGreaterThan(-65);
    expect(geoidHeight(47.37, 8.54)).toBeGreaterThan(44);
    expect(geoidHeight(47.37, 8.54)).toBeLessThan(52);
    // The ride from the screenshots: -22 m from the phone is well above sea level.
    expect(ellipsoidToSeaLevel(21.2, 72.83, -22)).toBeGreaterThan(25);
    expect(Number.isFinite(geoidHeight(90, 180))).toBe(true);
    expect(Number.isFinite(geoidHeight(-90, -179.9))).toBe(true);
  });
});

describe('direction arrows', () => {
  it('places arrows along the line pointing the way travelled', () => {
    const line = ride(HOME, [[0, 1000]], 10, 5);
    const arrows = directionArrows(line, 100, 12);
    expect(arrows).toHaveLength(10);
    const [l, tip, r] = arrows[0]!;
    // Going north, both arms sit south of the tip.
    expect(l!.lat).toBeLessThan(tip!.lat);
    expect(r!.lat).toBeLessThan(tip!.lat);
  });
});
