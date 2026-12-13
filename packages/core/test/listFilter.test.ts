import { describe, expect, it } from 'vitest';
import { activeFilterCount, applyFilter, DEFAULT_FILTER, type Filterable } from '../src/listFilter';

const now = 1_000 * 86_400_000;
const items: Array<Filterable & { kind: string }> = [
  { name: 'Morning walk', sport: 'walking', distance: 3_000, gain: 20, at: now - 86_400_000, kind: 'recorded' },
  { name: 'Alp loop', sport: 'hiking', distance: 14_000, gain: 900, at: now - 40 * 86_400_000, kind: 'planned' },
  { name: 'Coast ride', sport: 'road-cycling', distance: 62_000, gain: 400, at: now - 3 * 86_400_000, kind: 'imported' },
];
const view = (x: Filterable) => x;

describe('applyFilter', () => {
  it('sorts newest first by default and keeps everything', () => {
    expect(applyFilter(items, DEFAULT_FILTER, view, undefined, now).map((x) => x.name)).toEqual(['Morning walk', 'Coast ride', 'Alp loop']);
  });
  it('filters by sport, kind, length and date', () => {
    expect(applyFilter(items, { ...DEFAULT_FILTER, sport: 'hiking' }, view, undefined, now).map((x) => x.name)).toEqual(['Alp loop']);
    expect(applyFilter(items, { ...DEFAULT_FILTER, kind: 'imported' }, view, (x) => x.kind, now).map((x) => x.name)).toEqual(['Coast ride']);
    expect(applyFilter(items, { ...DEFAULT_FILTER, length: 'medium' }, view, undefined, now).map((x) => x.name)).toEqual(['Alp loop']);
    expect(applyFilter(items, { ...DEFAULT_FILTER, when: 'week' }, view, undefined, now).map((x) => x.name)).toEqual(['Morning walk', 'Coast ride']);
  });
  it('sorts by length, climbing and name', () => {
    expect(applyFilter(items, { ...DEFAULT_FILTER, sort: 'longest' }, view, undefined, now)[0]!.name).toBe('Coast ride');
    expect(applyFilter(items, { ...DEFAULT_FILTER, sort: 'climb' }, view, undefined, now)[0]!.name).toBe('Alp loop');
    expect(applyFilter(items, { ...DEFAULT_FILTER, sort: 'name' }, view, undefined, now)[0]!.name).toBe('Alp loop');
  });
  it('counts active filters, not the sort order', () => {
    expect(activeFilterCount({ ...DEFAULT_FILTER, sort: 'name' })).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTER, sport: 'walking', when: 'year' })).toBe(2);
  });
});
