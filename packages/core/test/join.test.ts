import { describe, expect, it } from 'vitest';
import { colorForDistance, destination, haversine, joinTracks } from '../src';

const line = (start: { lat: number; lon: number }, bearing: number, n: number, step = 100) =>
  Array.from({ length: n }, (_, i) => destination(start, bearing, i * step));

describe('joinTracks', () => {
  it('links the end of one track to the start of the next and adds up the distance', () => {
    const a = line({ lat: 21.17, lon: 72.83 }, 90, 11); // 1 km east
    const b = line(destination(a[10]!, 90, 500), 90, 11); // starts 500 m further on
    const j = joinTracks([a, b]);
    expect(j.points).toHaveLength(22);
    expect(j.connectors).toHaveLength(1);
    expect(j.gapDistance).toBeCloseTo(500, -1);
    expect(j.trackDistance).toBeCloseTo(2000, -1);
    expect(j.total).toBeCloseTo(2500, -1);
  });

  it('can flip a track so the joined line stays continuous', () => {
    const a = line({ lat: 21.17, lon: 72.83 }, 90, 11);
    const b = line(a[10]!, 90, 11).reverse(); // ends where a ends
    const kept = joinTracks([a, b]);
    expect(kept.gapDistance).toBeGreaterThan(900);
    const flipped = joinTracks([a, b], true);
    expect(flipped.gapDistance).toBeLessThan(1);
    expect(haversine(flipped.points[0]!, flipped.points[flipped.points.length - 1]!)).toBeCloseTo(2000, -1);
  });

  it('skips empty tracks', () => {
    expect(joinTracks([[], line({ lat: 1, lon: 1 }, 0, 3)]).points).toHaveLength(3);
  });
});

describe('colorForDistance', () => {
  it('uses bands from short to long', () => {
    expect(colorForDistance(1000)).toBe('#2E7D32');
    expect(colorForDistance(30_000)).toBe('#EF6C00');
    expect(colorForDistance(500_000)).toBe('#C62828');
  });
});
