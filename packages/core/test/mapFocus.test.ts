import { describe, expect, it } from 'vitest';
import { mapFocus } from '../src/mapFocus';

const walk = (lat: number, lon: number, startedAt: number) => ({
  startedAt,
  points: [
    { lat, lon },
    { lat: lat + 0.004, lon: lon + 0.004 },
  ],
});

describe('mapFocus', () => {
  it('fits all points for one track', () => {
    const r = mapFocus([walk(22.3, 70.8, 1)]);
    expect(r.partial).toBe(false);
    expect(r.points).toHaveLength(2);
  });

  it('fits everything when a long trip is in view', () => {
    const trip = { startedAt: 1, points: [{ lat: 22.3, lon: 73.2 }, { lat: 21.2, lon: 72.8 }] };
    const r = mapFocus([trip, walk(21.9, 71.4, 2)]);
    expect(r.partial).toBe(false);
    expect(r.points).toHaveLength(4);
  });

  it('fits everything when short tracks are close together', () => {
    const r = mapFocus([walk(22.3, 70.8, 1), walk(22.31, 70.81, 2)]);
    expect(r.partial).toBe(false);
    expect(r.points).toHaveLength(4);
  });

  it('fits the latest area when short tracks are far apart', () => {
    const r = mapFocus([walk(21.9, 71.4, 5), walk(21.2, 72.8, 2), walk(21.91, 71.41, 1)]);
    expect(r.partial).toBe(true);
    expect(r.points).toHaveLength(4);
    expect(r.points.every((p) => p.lat > 21.8)).toBe(true);
  });

  it('handles no tracks', () => {
    expect(mapFocus([])).toEqual({ points: [], partial: false });
  });
});
