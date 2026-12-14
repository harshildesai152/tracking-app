import { describe, expect, it } from 'vitest';
import { countRounds, roundAt } from '../src/rounds';
import type { TrackPoint } from '../src/types';
import { ORIGIN, walk } from './helpers';

/** Deterministic GPS-like wobble of up to `m` metres. */
function wobble(points: TrackPoint[], m: number): TrackPoint[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  return points.map((p) => ({ lat: p.lat + (rnd() * 2 * m) / 111_000, lon: p.lon + (rnd() * 2 * m) / 76_000 }));
}

const square = (side: number): Array<[number, number]> => [
  [0, side],
  [90, side],
  [180, side],
  [270, side],
];
const laps = (k: number, side = 60) => Array.from({ length: k }, () => square(side)).flat();

describe('countRounds', () => {
  it('counts laps of a small loop, starting and ending off the loop', () => {
    const track = walk(ORIGIN, [[45, 42], ...laps(6), [45, 42]], 5);
    const r = countRounds(wobble(track, 5));
    expect(r?.count).toBe(6);
    // GPS wobble adds some length, as it does on a phone.
    expect(r!.roundLength).toBeGreaterThan(220);
    expect(r!.roundLength).toBeLessThan(400);
  });

  it('counts twelve laps with noisy GPS', () => {
    const r = countRounds(wobble(walk(ORIGIN, laps(12, 50), 5), 6));
    expect(r?.count).toBe(12);
  });

  it('does not count a side trip as a round', () => {
    const side: Array<[number, number]> = [[270, 150], [180, 20], [90, 20], [0, 20], [90, 150]];
    const track = walk(ORIGIN, [...laps(3), ...side, ...laps(3)], 5);
    expect(countRounds(wobble(track, 4))?.count).toBe(6);
  });

  it('finds no rounds on an out-and-back walk', () => {
    expect(countRounds(walk(ORIGIN, [[90, 500], [270, 500]], 5))).toBeNull();
  });

  it('finds no rounds on a straight line', () => {
    expect(countRounds(walk(ORIGIN, [[30, 1000]], 5))).toBeNull();
  });

  it('counts a single loop as one round', () => {
    expect(countRounds(walk(ORIGIN, [[0, 50], [90, 100], [180, 100], [270, 100], [0, 50]], 5))?.count).toBe(1);
  });

  it('tells which round a point is in', () => {
    const track = walk(ORIGIN, laps(3), 5);
    const r = countRounds(track)!;
    expect(r.count).toBe(3);
    expect(roundAt(r, r.starts[0]!)).toBe(1);
    expect(roundAt(r, r.starts[2]! + 1)).toBe(3);
    expect(roundAt(r, r.end + 1)).toBeNull();
  });

  it('handles a walk like a park loop: in from the side, laps, a detour, and back out', () => {
    const detour: Array<[number, number]> = [[180, 120], [90, 15], [0, 15], [270, 15], [0, 120]];
    const track = walk(ORIGIN, [[45, 50], ...laps(4, 70), [0, 35], ...detour, [180, 35], ...laps(3, 70), [225, 50]], 4);
    expect(countRounds(wobble(track, 5))?.count).toBe(7);
  });

  it('stays quick on a long ride', () => {
    const legs: Array<[number, number]> = Array.from({ length: 60 }, (_, k) => [k % 2 ? 60 : 120, 800]);
    const track = walk(ORIGIN, legs, 10);
    const t0 = Date.now();
    expect(countRounds(track)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});
