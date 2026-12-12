import { describe, expect, it } from 'vitest';
import { detectStops, sameStop } from '../src/stops';
import type { TrackPoint } from '../src/types';

const LAT = 21.17;
const LON = 72.83;
const mPerDegLat = 111_195;
const walk = (startT: number, startM: number, metres: number, stepS = 5, speed = 1.4): TrackPoint[] => {
  const out: TrackPoint[] = [];
  for (let d = 0; d <= metres; d += speed * stepS) out.push({ lat: LAT + (startM + d) / mPerDegLat, lon: LON, time: startT + (d / speed) * 1000 });
  return out;
};
// Standing still with GPS wobbling by up to about 15 m.
const stand = (startT: number, atM: number, seconds: number): TrackPoint[] => {
  const out: TrackPoint[] = [];
  for (let s = 0; s <= seconds; s += 5) {
    const wobble = Math.sin(s * 1.7) * 15;
    out.push({ lat: LAT + (atM + wobble) / mPerDegLat, lon: LON + Math.cos(s) * 10 / 103_000, time: startT + s * 1000 });
  }
  return out;
};

describe('detectStops', () => {
  it('finds a 6 minute stand in the middle of a walk', () => {
    const a = walk(0, 0, 500);
    const t1 = a[a.length - 1]!.time! + 5000;
    const b = stand(t1, 500, 360);
    const t2 = b[b.length - 1]!.time! + 5000;
    const c = walk(t2, 500, 500);
    const stops = detectStops([[...a, ...b, ...c]]);
    expect(stops).toHaveLength(1);
    const s = stops[0]!;
    expect((s.leftAt - s.arrivedAt) / 1000).toBeGreaterThan(330);
    expect(Math.abs((s.lat - LAT) * mPerDegLat - 500)).toBeLessThan(40);
  });

  it('ignores short waits like traffic lights', () => {
    const a = walk(0, 0, 300);
    const b = stand(a[a.length - 1]!.time! + 5000, 300, 60);
    const c = walk(b[b.length - 1]!.time! + 5000, 300, 300);
    expect(detectStops([[...a, ...b, ...c]])).toHaveLength(0);
  });

  it('counts a pause in the recording at the same place', () => {
    const a = walk(0, 0, 300);
    const end = a[a.length - 1]!.time!;
    const b = walk(end + 10 * 60_000, 300, 300);
    const stops = detectStops([a, b]);
    expect(stops).toHaveLength(1);
    expect(stops[0]!.leftAt - stops[0]!.arrivedAt).toBeGreaterThanOrEqual(10 * 60_000);
  });

  it('leaves out waiting at the start and the end', () => {
    const a = stand(0, 0, 300);
    const b = walk(a[a.length - 1]!.time! + 5000, 0, 400);
    const c = stand(b[b.length - 1]!.time! + 5000, 400, 300);
    expect(detectStops([[...a, ...b, ...c]])).toHaveLength(0);
    expect(detectStops([[...a, ...b, ...c]], { skipEnds: false })).toHaveLength(2);
  });

  it('matches a saved stop with the detected visit', () => {
    const d = { lat: LAT, lon: LON, arrivedAt: 1_000_000, leftAt: 1_400_000 };
    expect(sameStop({ lat: LAT + 30 / mPerDegLat, lon: LON, arrivedAt: 1_100_000 }, d)).toBe(true);
    expect(sameStop({ lat: LAT + 300 / mPerDegLat, lon: LON, arrivedAt: 1_100_000 }, d)).toBe(false);
    expect(sameStop({ lat: LAT, lon: LON, arrivedAt: 3_000_000 }, d)).toBe(false);
  });
});
