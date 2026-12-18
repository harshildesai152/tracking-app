import { describe, expect, it } from 'vitest';
import {
  autoArrived,
  autoDeparture,
  autoFillSpeeds,
  autoMovementStart,
  autoNextWindow,
  autoOpenWindow,
  autoShouldWatch,
  autoStillFor,
  autoTrimBuffer,
  type AutoRoute,
  type TrackPoint,
} from '../src';

const IST = 330;
// 14 Dec 2026 is a Monday.
const at = (day: number, h: number, m = 0) => Date.UTC(2026, 11, day, h, m) - IST * 60_000;

const office = { lat: 21.17, lon: 72.83, label: 'Office' };
const home = { lat: 21.2, lon: 72.85, label: 'Home' };

const route = (patch: Partial<AutoRoute> = {}): AutoRoute => ({
  id: 'r',
  name: 'Office to home',
  // The departure rules below are about places; the riding-speed check has its own tests.
  sport: 'walking',
  mode: 'start-end',
  start: office,
  end: home,
  radius: 20,
  repeat: 'weekdays',
  days: [],
  date: null,
  from: 18 * 60,
  to: 20 * 60,
  on: true,
  stillStopMin: null,
  notify: false,
  lastRun: null,
  ...patch,
});

/** A fix `north` metres north of a point, at a time in seconds. */
const fix = (from: { lat: number; lon: number }, north: number, t: number, speed?: number, accuracy = 8): TrackPoint => ({
  lat: from.lat + north / 111_320,
  lon: from.lon,
  time: at(14, 18, 30) + t * 1000,
  accuracy,
  ...(speed !== undefined ? { speed } : {}),
});

describe('auto recording windows', () => {
  it('opens on the chosen days and times', () => {
    const r = route();
    expect(autoOpenWindow(r, at(14, 18, 30), IST)).toBe('2026-12-14');
    expect(autoOpenWindow(r, at(14, 17, 59), IST)).toBeNull();
    expect(autoOpenWindow(r, at(14, 20, 0), IST)).toBeNull();
    // Sunday 13 Dec is not a weekday.
    expect(autoOpenWindow(r, at(13, 18, 30), IST)).toBeNull();
    expect(autoOpenWindow(route({ repeat: 'days', days: [1] }), at(13, 18, 30), IST)).toBe('2026-12-13');
    expect(autoOpenWindow(route({ repeat: 'once', date: '2026-12-15' }), at(15, 19), IST)).toBe('2026-12-15');
    expect(autoOpenWindow(route({ repeat: 'once', date: '2026-12-15' }), at(14, 19), IST)).toBeNull();
    expect(autoOpenWindow(route({ on: false }), at(14, 18, 30), IST)).toBeNull();
  });

  it('keeps a window that runs past midnight on the day it started', () => {
    const r = route({ from: 23 * 60, to: 60, repeat: 'days', days: [2] });
    expect(autoOpenWindow(r, at(14, 23, 30), IST)).toBe('2026-12-14');
    expect(autoOpenWindow(r, at(15, 0, 30), IST)).toBe('2026-12-14');
    expect(autoOpenWindow(r, at(15, 23, 30), IST)).toBeNull();
  });

  it('records once per window and needs its points', () => {
    expect(autoShouldWatch(route({ lastRun: '2026-12-14' }), at(14, 18, 30), IST)).toBe(false);
    expect(autoShouldWatch(route({ lastRun: '2026-12-11' }), at(14, 18, 30), IST)).toBe(true);
    expect(autoShouldWatch(route({ end: null }), at(14, 18, 30), IST)).toBe(false);
    expect(autoShouldWatch(route({ mode: 'free', start: null, end: null }), at(14, 18, 30), IST)).toBe(true);
  });

  it('finds the next window', () => {
    const next = autoNextWindow([route(), route({ id: 'm', from: 8 * 60, to: 10 * 60 })], at(14, 12), IST);
    expect(next?.route.id).toBe('r');
    expect(next?.at).toBe(at(14, 18));
    // Friday evening: the next one is Monday morning.
    expect(autoNextWindow([route({ id: 'm', from: 8 * 60, to: 10 * 60 })], at(18, 21), IST)?.at).toBe(at(21, 8));
    expect(autoNextWindow([route({ on: false })], at(14, 12), IST)).toBeNull();
  });
});

describe('auto recording start and stop', () => {
  it('waits while you sit inside the circle with GPS drift', () => {
    const buf = [fix(office, 0, 0, 0.3), fix(office, 6, 5, 0.5, 15), fix(office, -4, 10, 0.4, 15), fix(office, 9, 15, 0.6, 20)];
    expect(autoDeparture(buf, route())).toBeNull();
  });

  it('starts once you leave the circle, from where you stood still', () => {
    const buf = [fix(office, 0, 0, 0.2), fix(office, 1, 5, 0.3), fix(office, 6, 8, 1.4), fix(office, 14, 12, 1.5), fix(office, 30, 18, 2), fix(office, 45, 24, 2.5)];
    expect(autoDeparture(buf, route())).toBe(1);
  });

  it('starts before the edge when you keep walking away for 10 seconds', () => {
    const buf = [fix(office, 0, 0, 0.1), fix(office, 2, 3, 1.1), fix(office, 5, 6, 1.1), fix(office, 9, 10, 1.2), fix(office, 13, 14, 1.2)];
    expect(autoDeparture(buf, route({ radius: 50 }))).toBe(0);
  });

  it('never starts from a place that was not the start point', () => {
    const elsewhere = { lat: 21.3, lon: 72.9 };
    const buf = [fix(elsewhere, 0, 0, 1.5), fix(elsewhere, 20, 10, 2), fix(elsewhere, 40, 20, 2)];
    expect(autoDeparture(buf, route())).toBeNull();
  });

  it('with a 10 m circle, waits while GPS drifts 25 m at home', () => {
    const r = route({ radius: 10 });
    const buf = [fix(office, 0, 0, 0.2, 15), fix(office, 22, 5, 0.3, 15), fix(office, 25, 10, 0.4, 15), fix(office, 24, 15, 0.2, 15)];
    expect(autoDeparture(buf, r)).toBeNull();
  });

  it('with a 10 m circle, still sees you at home when GPS is 35 m off, then starts when you ride off', () => {
    const r = route({ radius: 10 });
    const buf = [fix(office, 35, 0, 0.1, 12), fix(office, 34, 5, 0.2, 12), fix(office, 45, 8, 3), fix(office, 70, 12, 5), fix(office, 100, 16, 6)];
    expect(autoDeparture(buf, r)).toBe(1);
  });

  it('starts when the watch begins after you left, riding off within 500 m of the start', () => {
    const buf = [fix(office, 200, 0, 0.2), fix(office, 205, 3, 4), fix(office, 220, 6, 5), fix(office, 240, 10, 6), fix(office, 265, 14, 6)];
    expect(autoDeparture(buf, route())).toBe(0);
  });

  it('does not start near the start when riding towards it', () => {
    const buf = [fix(office, 300, 0, 6), fix(office, 270, 5, 6), fix(office, 240, 10, 6), fix(office, 210, 15, 6)];
    expect(autoDeparture(buf, route())).toBeNull();
  });

  it('does not start 2 km from the start point', () => {
    const buf = [fix(office, 2000, 0, 6), fix(office, 2030, 5, 6), fix(office, 2060, 10, 6), fix(office, 2090, 15, 6)];
    expect(autoDeparture(buf, route())).toBeNull();
  });

  it('starts anywhere with no fixed points after steady movement', () => {
    const r = route({ mode: 'free', start: null, end: null });
    expect(autoDeparture([fix(home, 0, 0, 0.2), fix(home, 3, 4, 1.2)], r)).toBeNull();
    const buf = [fix(home, 0, 0, 0.2), fix(home, 3, 4, 1.2), fix(home, 8, 8, 1.3), fix(home, 13, 12, 1.3), fix(home, 18, 16, 1.3)];
    expect(autoDeparture(buf, r)).toBe(0);
  });

  it('a ride route ignores a lunch walk out of the office, then starts on the bike', () => {
    const r = route({ sport: 'two-wheeler', mode: 'start', end: null, radius: 10 });
    const walk = [fix(office, 0, 0, 0.2), fix(office, 3, 3, 1.3), fix(office, 10, 8, 1.4), fix(office, 30, 20, 1.5), fix(office, 60, 40, 1.4), fix(office, 90, 60, 1.4)];
    expect(autoDeparture(walk, r)).toBeNull();
    const ride = [fix(office, 0, 0, 0.2), fix(office, 2, 2, 1.2), fix(office, 8, 4, 3), fix(office, 20, 6, 5), fix(office, 40, 8, 7), fix(office, 70, 10, 8)];
    expect(autoDeparture(ride, r)).toBe(0);
  });

  it('a ride route picks you up up to 5 km away once the phone saw you leave the start area', () => {
    const r = route({ sport: 'two-wheeler', mode: 'start', end: null });
    const buf = [fix(office, 1500, 0, 7), fix(office, 1530, 4, 8), fix(office, 1565, 8, 8), fix(office, 1600, 12, 9), fix(office, 1640, 16, 9)];
    expect(autoDeparture(buf, r)).toBeNull();
    expect(autoDeparture(buf, r, { leftStart: true })).toBe(0);
    // A walk at home stays a walk, even after leaving the start area.
    const walk = [fix(office, 1500, 0, 1.2), fix(office, 1505, 4, 1.3), fix(office, 1510, 8, 1.3), fix(office, 1515, 12, 1.4), fix(office, 1520, 16, 1.4)];
    expect(autoDeparture(walk, r, { leftStart: true })).toBeNull();
    // On foot, the 500 m limit stays.
    expect(autoDeparture(buf, route({ mode: 'start', end: null }), { leftStart: true })).toBeNull();
  });

  it('walks back to the last still fix', () => {
    const buf = [fix(office, 0, 0, 0), fix(office, 0, 1, 0.1), fix(office, 2, 2, 1), fix(office, 5, 3, 1.2)];
    expect(autoMovementStart(buf, 3)).toBe(1);
  });

  it('stops in the end circle', () => {
    expect(autoArrived(fix(home, 15, 0), route())).toBe(true);
    expect(autoArrived(fix(home, 60, 0), route())).toBe(false);
    expect(autoArrived(fix(home, 0, 0), route({ mode: 'start' }))).toBe(false);
  });

  it('allows rough GPS at a small end circle', () => {
    // Parked 35 m from the end point with a 10 m circle still counts; 60 m away doesn't.
    expect(autoArrived(fix(home, 35, 0), route({ radius: 10 }))).toBe(true);
    expect(autoArrived(fix(home, 60, 0), route({ radius: 10 }))).toBe(false);
  });

  it('measures standing still and trims the buffer', () => {
    const buf = [fix(home, 100, 0), fix(home, 5, 60), fix(home, 8, 300), fix(home, 2, 600)];
    expect(autoStillFor(buf)).toBe(540_000);
    expect(autoTrimBuffer(buf, 300_000).length).toBe(2);
  });
});

describe('speeds the phone leaves out', () => {
  // A fix `east` metres east of the office, `t` seconds in, with the phone's speed set to 0.
  const east = (m: number, t: number): TrackPoint => ({ lat: office.lat, lon: office.lon + m / (111_320 * Math.cos((office.lat * Math.PI) / 180)), time: at(14, 18, 30) + t * 1000, accuracy: 5, speed: 0 });

  it('works out the speed of a ride from the fixes', () => {
    const ride = Array.from({ length: 40 }, (_, t) => east(t * 8, t));
    const filled = autoFillSpeeds(ride);
    expect(filled[30]?.speed ?? 0).toBeGreaterThan(6);
    // A two-wheeler route starts even though the phone said 0 km/h the whole way.
    expect(autoDeparture(ride, route({ sport: 'two-wheeler', mode: 'start' }))).not.toBeNull();
  });

  it('does not count GPS drift while standing as moving', () => {
    const still = Array.from({ length: 40 }, (_, t) => east(t % 2 === 0 ? 0 : 6, t));
    expect(Math.max(...autoFillSpeeds(still).map((p) => p.speed ?? 0))).toBeLessThan(0.85);
    expect(autoDeparture(still, route({ sport: 'two-wheeler', mode: 'start' }))).toBeNull();
  });
});
