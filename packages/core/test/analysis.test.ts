import { describe, expect, it } from 'vitest';
import { climbCategory, findClimbs, gradientBuckets, splitIntoStages, trimPrivacyZone } from '../src';
import type { TrackPoint } from '../src';

// 10 km north-south line: flat 2 km, climb 300 m over 3 km (10%), flat 2 km, climb 60 m over 1 km, descent.
const profile = (d: number) => {
  if (d < 2000) return 500;
  if (d < 5000) return 500 + (d - 2000) * 0.1;
  if (d < 7000) return 800;
  if (d < 8000) return 800 + (d - 7000) * 0.06;
  return 860 - (d - 8000) * 0.1;
};
const pts: TrackPoint[] = Array.from({ length: 501 }, (_, i) => ({ lat: 46 + (i * 20) / 111_195, lon: 8, ele: profile(i * 20) }));

describe('route analysis', () => {
  it('finds both climbs with their gain and gradient', () => {
    const c = findClimbs(pts);
    expect(c).toHaveLength(2);
    expect(c[0]!.gain).toBeCloseTo(300, -1);
    expect(c[0]!.averageGrade).toBeCloseTo(10, 0);
    expect(c[1]!.gain).toBeCloseTo(60, -1);
    expect(climbCategory(c[0]!)).toBe('3');
  });

  it('sorts uphill distance into gradient bands', () => {
    const b = gradientBuckets(pts);
    expect(b.moderate).toBeGreaterThan(3500);
    expect(b.steep).toBe(0);
  });

  it('splits into stages of similar effort', () => {
    const cuts = splitIntoStages(pts, 3);
    expect(cuts).toHaveLength(4);
    expect(cuts[0]).toBe(0);
    expect(cuts[3]).toBe(500);
    // The first stage carries the long climb, so it ends sooner than a third of the distance.
    expect(cuts[1]).toBeLessThan(200);
  });

  it('removes points near home and splits the track there', () => {
    const zone = { lat: pts[250]!.lat, lon: 8, radius: 500 };
    const out = trimPrivacyZone([pts], zone);
    expect(out).toHaveLength(2);
    expect(out[0]!.length + out[1]!.length).toBeLessThan(501 - 40);
  });
});
