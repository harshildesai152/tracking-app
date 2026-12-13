import type { Sport } from './types';

export type SortKey = 'newest' | 'oldest' | 'longest' | 'shortest' | 'climb' | 'name';
export type LengthBand = 'any' | 'short' | 'medium' | 'long' | 'very-long';
export type WhenBand = 'any' | 'week' | 'month' | 'year';

export interface ListFilter {
  sport: Sport | 'all';
  /** Free extra filter, such as where a route came from. 'all' shows everything. */
  kind: string;
  sort: SortKey;
  length: LengthBand;
  when: WhenBand;
}

export const DEFAULT_FILTER: ListFilter = { sport: 'all', kind: 'all', sort: 'newest', length: 'any', when: 'any' };

export const SORT_LABEL: Record<SortKey, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  longest: 'Longest first',
  shortest: 'Shortest first',
  climb: 'Most climbing',
  name: 'Name A to Z',
};

/** Length bands in metres: [from, to). */
export const LENGTH_BANDS: Record<Exclude<LengthBand, 'any'>, [number, number]> = {
  short: [0, 5_000],
  medium: [5_000, 20_000],
  long: [20_000, 50_000],
  'very-long': [50_000, Infinity],
};

const WHEN_MS: Record<Exclude<WhenBand, 'any'>, number> = { week: 7 * 86_400_000, month: 30 * 86_400_000, year: 365 * 86_400_000 };

export interface Filterable {
  name: string;
  sport: Sport;
  distance: number;
  gain: number;
  /** When it was recorded or saved, in ms. */
  at: number;
}

/** How many settings differ from the defaults (sort order not counted). */
export function activeFilterCount(f: ListFilter): number {
  return (f.sport !== 'all' ? 1 : 0) + (f.kind !== 'all' ? 1 : 0) + (f.length !== 'any' ? 1 : 0) + (f.when !== 'any' ? 1 : 0);
}

/** Filters and sorts a list. `kindOf` says which kind an item is, for the kind filter. */
export function applyFilter<T>(items: readonly T[], f: ListFilter, view: (t: T) => Filterable, kindOf?: (t: T) => string, now = Date.now()): T[] {
  const out = items.filter((t) => {
    const v = view(t);
    if (f.sport !== 'all' && v.sport !== f.sport) return false;
    if (f.kind !== 'all' && kindOf && kindOf(t) !== f.kind) return false;
    if (f.length !== 'any') {
      const [lo, hi] = LENGTH_BANDS[f.length];
      if (v.distance < lo || v.distance >= hi) return false;
    }
    if (f.when !== 'any' && now - v.at > WHEN_MS[f.when]) return false;
    return true;
  });
  const by: Record<SortKey, (a: Filterable, b: Filterable) => number> = {
    newest: (a, b) => b.at - a.at,
    oldest: (a, b) => a.at - b.at,
    longest: (a, b) => b.distance - a.distance,
    shortest: (a, b) => a.distance - b.distance,
    climb: (a, b) => b.gain - a.gain,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  const cmp = by[f.sort];
  return out.map((t) => ({ t, v: view(t) })).sort((a, b) => cmp(a.v, b.v)).map((x) => x.t);
}
