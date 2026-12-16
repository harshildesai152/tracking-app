import { describe, expect, it } from 'vitest';
import { destination } from '../src/geo';
import { GroupWatch, groupAlertText, watchRoute } from '../src/groupAlerts';
import type { RiderTrack } from '../src/groupRide';

const start = { lat: 23.0, lon: 72.5 };
function track(at: { lat: number; lon: number }, t: number, heardAt = t): RiderTrack {
  return { rider: 'r1', latest: { rider: 'r1', seq: t, t, lat: at.lat, lon: at.lon }, trail: [], via: 'online', heardAt };
}

describe('GroupWatch', () => {
  it('says once that a rider stopped after moving, and again only after moving on', () => {
    const w = new GroupWatch();
    let t = 0;
    let pos = start;
    const out: string[] = [];
    // Moving 100 m every 10 s for a minute.
    for (let i = 0; i < 6; i++) {
      pos = destination(pos, 90, 100);
      t += 10_000;
      out.push(...w.check(t, [track(pos, t)], null).map((a) => a.kind));
    }
    // Standing still for 4 minutes.
    for (let i = 0; i < 24; i++) {
      t += 10_000;
      out.push(...w.check(t, [track(pos, t)], null).map((a) => a.kind));
    }
    expect(out).toEqual(['stopped']);
    // Moves on, then stops again.
    pos = destination(pos, 90, 200);
    t += 10_000;
    w.check(t, [track(pos, t)], null);
    for (let i = 0; i < 20; i++) {
      t += 10_000;
      out.push(...w.check(t, [track(pos, t)], null).map((a) => a.kind));
    }
    expect(out).toEqual(['stopped', 'stopped']);
  });

  it('does not call a rider stopped who never moved, such as at the start', () => {
    const w = new GroupWatch();
    const out = [];
    for (let t = 0; t < 10 * 60_000; t += 10_000) out.push(...w.check(t, [track(start, t)], null));
    expect(out).toEqual([]);
  });

  it('says when nothing is heard for 2 minutes, and again after being heard', () => {
    const w = new GroupWatch();
    expect(w.check(0, [track(start, 0)], null)).toEqual([]);
    expect(w.check(110_000, [track(start, 0)], null)).toEqual([]);
    expect(w.check(125_000, [track(start, 0)], null)).toEqual([{ rider: 'r1', kind: 'lost' }]);
    expect(w.check(200_000, [track(start, 0)], null)).toEqual([]);
    w.check(210_000, [track(start, 210_000)], null);
    expect(w.check(340_000, [track(start, 210_000)], null).map((a) => a.kind)).toEqual(['lost']);
  });

  it('says when a rider is off the route for 30 s, and again only after coming back', () => {
    const line = [start, destination(start, 0, 2000)];
    const route = watchRoute(line);
    const w = new GroupWatch();
    const on = destination(start, 0, 500);
    const off = destination(on, 90, 300);
    expect(w.check(0, [track(on, 0)], route)).toEqual([]);
    expect(w.check(10_000, [track(off, 10_000)], route)).toEqual([]);
    expect(w.check(30_000, [track(off, 30_000)], route)).toEqual([]);
    const a = w.check(41_000, [track(off, 41_000)], route);
    expect(a.map((x) => x.kind)).toEqual(['offRoute']);
    expect(a[0]?.distance).toBeGreaterThan(290);
    expect(w.check(80_000, [track(off, 80_000)], route)).toEqual([]);
    // 120 m away is neither back nor a new alert.
    expect(w.check(90_000, [track(destination(on, 90, 120), 90_000)], route)).toEqual([]);
    w.check(100_000, [track(on, 100_000)], route);
    w.check(110_000, [track(off, 110_000)], route);
    expect(w.check(145_000, [track(off, 145_000)], route).map((x) => x.kind)).toEqual(['offRoute']);
  });

  it('gives plain words for each alert', () => {
    expect(groupAlertText({ rider: 'r1', kind: 'stopped' }, 'Ravi').title).toBe('Ravi has stopped');
    expect(groupAlertText({ rider: 'r1', kind: 'offRoute', distance: 210 }, 'Ravi').text).toContain('210 m');
    expect(groupAlertText({ rider: 'r1', kind: 'lost' }, 'Ravi').title).toBe('Nothing heard from Ravi');
  });

  it('has no route watch for a route with under 2 points', () => {
    expect(watchRoute([start])).toBeNull();
    expect(watchRoute(null)).toBeNull();
  });
});
