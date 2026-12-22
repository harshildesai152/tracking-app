import { describe, expect, it } from 'vitest';
import { destination, haversine } from '../src/geo';
import { applyPosition, trailForMap, trailLinesForMap, type GroupPosition, type GroupState } from '../src/groupRide';
import { keepTrailPoint } from '../src/groupSender';

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Fixes every 3 s for `secs`, wandering up to `jitter` m around a path. */
function fixes(rider: string, start: { lat: number; lon: number }, speed: number, secs: number, jitter: number, seed: number): GroupPosition[] {
  const r = rng(seed);
  const out: GroupPosition[] = [];
  for (let i = 0; i * 3 <= secs; i++) {
    const t = 1_700_000_000_000 + i * 3000;
    const along = destination(start, 0, speed * i * 3);
    const p = destination(along, r() * 360, r() * jitter);
    out.push({ rider, seq: i + 1, lat: p.lat, lon: p.lon, t, accuracy: 20 + r() * 15, speed: speed > 0 ? speed + (r() - 0.5) * 0.4 : r() * 0.6, heading: 0 });
  }
  return out;
}

function receive(all: GroupPosition[]): GroupState {
  let state: GroupState = {};
  for (const p of all) state = applyPosition(state, p, 'online', p.t).state;
  return state;
}

describe('group riders standing still', () => {
  const home = { lat: 22.3072, lon: 73.1812 };

  it('two still phones draw no line for each other', () => {
    const a = fixes('riderAAAA', home, 0, 300, 35, 1);
    const b = fixes('riderBBBB', destination(home, 90, 13), 0, 300, 35, 2);
    const seenByA = receive(b);
    const seenByB = receive(a);
    expect(trailForMap(seenByA.riderBBBB!.trail).length).toBeLessThan(2);
    expect(trailForMap(seenByB.riderAAAA!.trail).length).toBeLessThan(2);
  });

  it('a still phone sends few trail points for drift', () => {
    const a = fixes('riderAAAA', home, 0, 300, 35, 3);
    let last: GroupPosition | null = null;
    let kept = 0;
    for (const p of a) if (keepTrailPoint(last, p)) { kept++; last = p; }
    expect(kept).toBeLessThan(a.length / 4);
  });

  it('one stray fix draws nothing', () => {
    const still = fixes('riderBBBB', home, 0, 60, 10, 7);
    still.splice(10, 0, { ...still[10]!, ...destination(home, 45, 120), seq: 10.5 });
    expect(trailForMap(receive(still.map((p, i) => ({ ...p, seq: i + 1 }))).riderBBBB!.trail).length).toBeLessThan(2);
  });

  it('a moving rider still draws a line that reaches them', () => {
    const b = fixes('riderBBBB', home, 1.5, 300, 6, 4);
    const drawn = trailForMap(receive(b).riderBBBB!.trail);
    expect(drawn.length).toBeGreaterThan(5);
    expect(haversine(drawn[drawn.length - 1]!, b[b.length - 1]!)).toBeLessThan(1);
    expect(haversine(drawn[0]!, drawn[drawn.length - 1]!)).toBeGreaterThan(400);
  });

  it('stopping after a ride keeps the ride and adds no drift', () => {
    const ride = fixes('riderBBBB', home, 1.5, 120, 5, 5);
    const end = ride[ride.length - 1]!;
    const stop = fixes('riderBBBB', end, 0, 240, 35, 6).map((p, i) => ({ ...p, seq: ride.length + i + 1, t: end.t + (i + 1) * 3000 }));
    const drawn = trailForMap(receive([...ride, ...stop]).riderBBBB!.trail);
    const rideOnly = trailForMap(receive(ride).riderBBBB!.trail);
    expect(drawn.length).toBeLessThanOrEqual(rideOnly.length + 1);
  });
});

describe('standing still by the rider\x27s own speed (build 81)', () => {
  const at = (seq: number, north: number, east: number, speed?: number) => ({ rider: 'riderL', seq, t: seq * 3000, lat: 23 + north / 111_320, lon: 72 + east / 102_000, accuracy: 8, ...(speed !== undefined ? { speed } : {}) });

  it('draws no line from wander of 40 to 60 m while the speed says still', () => {
    const wander: Array<[number, number]> = [[0, 0], [45, 10], [50, 55], [-10, 60], [-40, 20], [5, -45], [40, -30], [0, 0]];
    const trail = wander.map(([n, e], i) => at(i + 1, n, e, 0.1));
    expect(trailForMap(trail).length).toBeLessThan(2);
  });

  it('still draws a walk', () => {
    const trail = Array.from({ length: 20 }, (_, i) => at(i + 1, i * 15, 0, 1.3));
    expect(trailForMap(trail).length).toBeGreaterThan(5);
  });

  it('keeps drawing riders whose phone sends no speed, as before', () => {
    const trail = Array.from({ length: 20 }, (_, i) => at(i + 1, i * 40, 0));
    expect(trailForMap(trail).length).toBeGreaterThan(5);
  });
});

describe('pieces of a friend\x27s line (build 89)', () => {
  const at = (seq: number, t: number, north: number, accuracy = 8) => ({ rider: 'riderL', seq, t, lat: 21.2 + north / 111_320, lon: 72.8, accuracy, speed: 1.3 });

  it('does not join an old spot far away to the newest positions', () => {
    const old = at(1, 0, -2000);
    const walk = Array.from({ length: 12 }, (_, i) => at(i + 2, 600_000 + i * 10_000, i * 13));
    const lines = trailLinesForMap([old, ...walk]);
    expect(lines.length).toBe(1);
    expect(lines[0]!.every((p) => p.lat > 21.19)).toBe(true);
  });

  it('leaves out a rough first fix and a GPS jump', () => {
    const rough = at(1, 0, -1500, 900);
    const walk = Array.from({ length: 12 }, (_, i) => at(i + 2, 10_000 + i * 10_000, i * 13));
    expect(trailLinesForMap([rough, ...walk]).flat().every((p) => p.lat > 21.19)).toBe(true);
  });

  it('draws a normal walk in one piece, as before', () => {
    const walk = Array.from({ length: 20 }, (_, i) => at(i + 1, i * 10_000, i * 15));
    expect(trailLinesForMap(walk)).toEqual([trailForMap(walk)]);
  });
});
