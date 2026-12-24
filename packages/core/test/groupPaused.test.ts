import { describe, expect, it } from 'vitest';
import { fromWire, toWire } from '../src/groupRide';

describe('paused rider (build 97)', () => {
  it('carries the paused mark on the wire', () => {
    const w = toWire({ rider: 'abcdefghij', seq: 3, lat: 21.1, lon: 72.8, t: 1000, paused: true });
    expect(w.pa).toBe(1);
    expect(fromWire('abcdefghij', w)?.paused).toBe(true);
    expect(toWire({ rider: 'abcdefghij', seq: 4, lat: 21.1, lon: 72.8, t: 2000 }).pa).toBeUndefined();
  });
});
