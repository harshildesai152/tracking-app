import { describe, expect, it } from 'vitest';
import {
  bearing,
  matchCoversTrack,
  usableMatchedLine,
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

describe('matchCoversTrack / usableMatchedLine', () => {
  // A straight track of about 1.1 km heading north.
  const track = Array.from({ length: 12 }, (_, i) => ({ lat: 23.0 + i * 0.0009, lon: 72.5 }));
  it('accepts a match that follows the whole track', () => {
    const matched = track.map((p) => ({ lat: p.lat, lon: p.lon + 0.0001 }));
    expect(matchCoversTrack(track, matched)).toBe(true);
    expect(usableMatchedLine([track], [matched])).toEqual([matched]);
  });
  it('rejects a match that covers only the first part', () => {
    const matched = track.slice(0, 3);
    expect(matchCoversTrack(track, matched)).toBe(false);
    expect(usableMatchedLine([track], [matched])).toBeNull();
  });
  it('rejects a match that ends far from where the track ends', () => {
    const matched = [...track.slice(0, 11), { lat: 23.0, lon: 72.51 }];
    expect(matchCoversTrack(track, matched)).toBe(false);
  });
  it('returns null when nothing was matched', () => {
    expect(usableMatchedLine([track], null)).toBeNull();
    expect(usableMatchedLine([track], [])).toBeNull();
  });
});
