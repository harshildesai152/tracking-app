import { describe, expect, it } from 'vitest';
import { destination } from '../src/geo';
import { Announcer } from '../src/navigation/announcer';
import { generateManeuvers } from '../src/navigation/maneuvers';
import { spokenDistance } from '../src/navigation/phrases';
import { RouteTracker } from '../src/navigation/tracker';
import { ActivityRecorder } from '../src/recorder';
import { ORIGIN, walk } from './helpers';

// East for 600 m, then north for 400 m: one left turn.
const line = walk(ORIGIN, [[90, 600], [0, 400]]);

describe('maneuvers', () => {
  it('finds the left turn in an L-shaped line', () => {
    const m = generateManeuvers(line);
    expect(m.map((x) => x.type)).toEqual(['depart', 'left', 'arrive']);
    expect(m[1]!.distanceAlong).toBeCloseTo(600, -1);
  });

  it('does not report turns on a gently wiggling path', () => {
    const wiggle = walk(ORIGIN, [[80, 100], [100, 100], [85, 100], [95, 100]]);
    expect(generateManeuvers(wiggle).map((x) => x.type)).toEqual(['depart', 'arrive']);
  });
});

describe('route tracker', () => {
  const route = { coordinates: line, maneuvers: generateManeuvers(line) };

  it('reports progress and distance to the next turn', () => {
    const t = new RouteTracker(route);
    const s = t.update({ ...destination(ORIGIN, 90, 400), accuracy: 5 });
    expect(s.distanceAlong).toBeCloseTo(400, 0);
    expect(s.nextManeuver?.type).toBe('left');
    expect(s.distanceToNextManeuver).toBeCloseTo(200, -1);
    expect(s.remainingDistance).toBeCloseTo(600, -1);
    expect(s.offRoute).toBe(false);
  });

  it('needs several far fixes before declaring off route, and recovers with hysteresis', () => {
    const t = new RouteTracker(route, { offRouteDistance: 30, offRouteFixes: 3 });
    const onLine = destination(ORIGIN, 90, 300);
    t.update(onLine);
    const away = destination(onLine, 180, 80);
    expect(t.update(away).offRoute).toBe(false);
    expect(t.update(away).offRoute).toBe(false);
    const third = t.update(away);
    expect(third.offRoute).toBe(true);
    expect(third.distanceFromRoute).toBeCloseTo(80, 0);
    expect(third.bearingToRoute).toBeCloseTo(0, 0);
    // 25 m away is inside the limit but not clearly back: still off route.
    expect(t.update(destination(onLine, 180, 25)).offRoute).toBe(true);
    expect(t.update(destination(onLine, 180, 5)).offRoute).toBe(false);
  });

  it('detects arrival', () => {
    const t = new RouteTracker(route);
    t.update(destination(ORIGIN, 90, 600));
    const end = line[line.length - 1]!;
    expect(t.update(end).arrived).toBe(true);
  });

  it('stays on the outbound leg of an out-and-back route', () => {
    const back = walk(ORIGIN, [[90, 500], [270, 500]]);
    const t = new RouteTracker({ coordinates: back, maneuvers: generateManeuvers(back) });
    const s = t.update(destination(ORIGIN, 90, 100));
    expect(s.distanceAlong).toBeCloseTo(100, 0);
  });
});

describe('announcer', () => {
  const route = { coordinates: line, maneuvers: generateManeuvers(line) };

  it('speaks each stage once and in order', () => {
    const t = new RouteTracker(route);
    const a = new Announcer();
    const said: string[] = [];
    for (let d = 0; d <= 1000; d += 10) {
      const p = d <= 600 ? destination(ORIGIN, 90, d) : destination(destination(ORIGIN, 90, 600), 0, d - 600);
      const msg = a.next(t.update(p), 1.2, d * 1000);
      if (msg) said.push(msg);
    }
    expect(said).toEqual([
      'In 500 meters, turn left.',
      'In 150 meters, turn left.',
      'Turn left now.',
      'In 400 meters, you will reach your destination.',
      'You are approaching your destination.',
      'You have arrived at your destination.',
    ]);
  });

  it('warns once when off route, then confirms the return', () => {
    const t = new RouteTracker(route);
    const a = new Announcer();
    const away = destination(destination(ORIGIN, 90, 300), 180, 100);
    t.update(destination(ORIGIN, 90, 300));
    const msgs = [0, 1, 2, 3].map((i) => a.next(t.update(away), 1, i * 1000));
    expect(msgs.filter((m) => m?.startsWith('You are off route'))).toEqual([
      'You are off route. Head north for 100 meters to return to the route.',
    ]);
    expect(a.next(t.update(destination(ORIGIN, 90, 310)), 1, 10_000)).toBe('You are back on route.');
  });

  it('rounds spoken distances naturally', () => {
    expect(spokenDistance(187)).toBe('200 meters');
    expect(spokenDistance(42)).toBe('40 meters');
    expect(spokenDistance(1530)).toBe('1.5 kilometers');
    expect(spokenDistance(1000)).toBe('1 kilometer');
    expect(spokenDistance(300, 'imperial')).toBe('1000 feet');
  });
});

describe('activity recorder', () => {
  it('runs start, pause, resume and finish with separate segments', () => {
    const r = new ActivityRecorder('hiking');
    r.start(0);
    const pts = walk(ORIGIN, [[0, 200]], 10).map((p, i) => ({ ...p, time: i * 10_000 }));
    for (const p of pts.slice(0, 10)) r.addFix(p);
    r.pause(100_000);
    expect(r.addFix(pts[12]!)).toBe(false);
    r.resume(400_000);
    for (const p of pts.slice(10)) r.addFix({ ...p, time: p.time! + 300_000 });
    const snap = r.finish(500_000);
    expect(snap.status).toBe('finished');
    expect(snap.segments).toHaveLength(2);
    expect(snap.elapsed).toBe(200_000);
    expect(snap.stats.distance).toBeGreaterThan(180);
  });
});
