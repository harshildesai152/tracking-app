import { describe, expect, it } from 'vitest';
import { colorsClash, groupColors, riderColor } from '../src/groupRide';

describe('group colours (build 101)', () => {
  it('sees orange and red as too close, orange and blue as fine', () => {
    expect(colorsClash('#FF7A1A', '#E53935')).toBe(true);
    expect(colorsClash('#FF7A1A', '#1E88E5')).toBe(false);
  });
  it('moves a rider off a colour like your own line, and keeps riders apart', () => {
    const c = groupColors([1, 2], '#FF7A1A');
    expect(colorsClash(c.get(1)!, '#FF7A1A')).toBe(false);
    expect(c.get(1)).not.toBe(c.get(2));
    expect(colorsClash(c.get(1)!, c.get(2)!)).toBe(false);
  });
  it('keeps the usual colour when nothing clashes', () => {
    expect(groupColors([0], '#FF7A1A').get(0)).toBe(riderColor(0));
  });
});
