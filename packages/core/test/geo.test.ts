import { describe, expect, it } from 'vitest';
import {
  bearing,
  bearingDelta,
  compassName,
  cumulativeDistances,
  destination,
  haversine,
  pointAlong,
  projectOnLine,
  simplify,
} from '../src/geo';
import { decodePolyline, encodePolyline } from '../src/polyline';
import { ORIGIN, walk } from './helpers';

describe('geo', () => {
  it('measures a known distance (Paris to London about 343.5 km)', () => {
    const d = haversine({ lat: 48.8566, lon: 2.3522 }, { lat: 51.5074, lon: -0.1278 });
    expect(d / 1000).toBeCloseTo(343.5, 0);
  });

  it('destination and bearing are consistent', () => {
    const p = destination(ORIGIN, 60, 1000);
    expect(haversine(ORIGIN, p)).toBeCloseTo(1000, 3);
    expect(bearing(ORIGIN, p)).toBeCloseTo(60, 1);
  });

  it('bearingDelta wraps around north', () => {
    expect(bearingDelta(350, 10)).toBe(20);
    expect(bearingDelta(10, 350)).toBe(-20);
    expect(compassName(44)).toBe('northeast');
    expect(compassName(359)).toBe('north');
  });

  it('projects a point onto a line and reports distance along it', () => {
    const line = walk(ORIGIN, [[90, 500]]);
    const cum = cumulativeDistances(line);
    const query = destination(destination(ORIGIN, 90, 237), 0, 15);
    const proj = projectOnLine(query, line, cum);
    expect(proj).not.toBeNull();
    expect(proj?.distance).toBeCloseTo(15, 0);
    expect(proj?.distanceAlong).toBeCloseTo(237, 0);
    expect(haversine(pointAlong(line, cum, 237), proj!.point)).toBeLessThan(1);
  });

  it('simplify keeps corners and drops collinear points', () => {
    const line = walk(ORIGIN, [[0, 300], [90, 300]]);
    const simple = simplify(line, 2);
    expect(simple.length).toBe(3);
  });

  it('round-trips encoded polylines at precision 5 and 6', () => {
    const pts = [
      { lat: 38.5, lon: -120.2 },
      { lat: 40.7, lon: -120.95 },
      { lat: 43.252, lon: -126.453 },
    ];
    expect(encodePolyline(pts)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    const back = decodePolyline(encodePolyline(pts, 6), 6);
    back.forEach((p, i) => {
      expect(p.lat).toBeCloseTo(pts[i]!.lat, 6);
      expect(p.lon).toBeCloseTo(pts[i]!.lon, 6);
    });
  });
});
