import { cumulativeDistances, haversine, projectOnLine, simplify, type LatLng, type TrackPoint } from '@tracking/core';
import { getJson, type ProviderContext } from './http';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

export type PoiKind = 'water' | 'shelter' | 'toilets' | 'bike-repair' | 'transit' | 'viewpoint' | 'peak' | 'food';

const POI_FILTERS: Record<PoiKind, string[]> = {
  water: ['["amenity"="drinking_water"]', '["natural"="spring"]["drinking_water"="yes"]'],
  shelter: ['["amenity"="shelter"]', '["tourism"="alpine_hut"]', '["tourism"="wilderness_hut"]'],
  toilets: ['["amenity"="toilets"]'],
  'bike-repair': ['["amenity"="bicycle_repair_station"]', '["shop"="bicycle"]'],
  transit: ['["highway"="bus_stop"]', '["railway"="station"]', '["railway"="halt"]'],
  viewpoint: ['["tourism"="viewpoint"]'],
  peak: ['["natural"="peak"]["name"]'],
  food: ['["amenity"="cafe"]', '["amenity"="restaurant"]'],
};

export const POI_LABEL: Record<PoiKind, string> = {
  water: 'Drinking water',
  shelter: 'Shelter or hut',
  toilets: 'Toilets',
  'bike-repair': 'Bike repair',
  transit: 'Public transport',
  viewpoint: 'Viewpoint',
  peak: 'Peak',
  food: 'Food and drink',
};

export interface Poi extends LatLng {
  id: string;
  kind: PoiKind;
  name: string;
  tags: Record<string, string>;
  /** Distance along the route to the closest point, when searched along a route. */
  distanceAlong?: number;
  /** Distance from the route, when searched along a route. */
  offRoute?: number;
}

function classify(tags: Record<string, string>): PoiKind | null {
  if (tags.amenity === 'drinking_water' || tags.natural === 'spring') return 'water';
  if (tags.amenity === 'shelter' || tags.tourism === 'alpine_hut' || tags.tourism === 'wilderness_hut') return 'shelter';
  if (tags.amenity === 'toilets') return 'toilets';
  if (tags.amenity === 'bicycle_repair_station' || tags.shop === 'bicycle') return 'bike-repair';
  if (tags.highway === 'bus_stop' || tags.railway === 'station' || tags.railway === 'halt') return 'transit';
  if (tags.tourism === 'viewpoint') return 'viewpoint';
  if (tags.natural === 'peak') return 'peak';
  if (tags.amenity === 'cafe' || tags.amenity === 'restaurant') return 'food';
  return null;
}

/** Builds an Overpass query for POIs within `radius` metres of a line. Exposed for tests. */
export function buildPoiQuery(line: readonly LatLng[], kinds: readonly PoiKind[], radius: number): string {
  const coords = line.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(',');
  const parts = kinds.flatMap((k) => POI_FILTERS[k].map((f) => `node${f}(around:${radius},${coords});`));
  return `[out:json][timeout:25];(${parts.join('')});out body 300;`;
}

/**
 * Finds POIs along a route from OpenStreetMap through the public Overpass API.
 * The line is simplified first so the query stays small.
 */
export async function poisAlongRoute(ctx: ProviderContext, route: readonly TrackPoint[], kinds: readonly PoiKind[], radius = 300): Promise<Poi[]> {
  if (route.length < 2 || !kinds.length) return [];
  let line = simplify(route, 30);
  for (let tol = 60; line.length > 120; tol *= 2) line = simplify(route, tol);
  const res = await getJson<{ elements?: Array<{ id: number; lat: number; lon: number; tags?: Record<string, string> }> }>(ctx, 'OpenStreetMap POIs', OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(buildPoiQuery(line, kinds, radius))}`,
  });
  const cum = cumulativeDistances(route);
  const out: Poi[] = [];
  for (const e of res.elements ?? []) {
    const tags = e.tags ?? {};
    const kind = classify(tags);
    if (!kind) continue;
    const proj = projectOnLine(e, route, cum);
    if (!proj) continue;
    out.push({
      id: `n${e.id}`,
      kind,
      name: tags.name ?? POI_LABEL[kind],
      lat: e.lat,
      lon: e.lon,
      tags,
      distanceAlong: proj.distanceAlong,
      offRoute: proj.distance,
    });
  }
  return out.sort((a, b) => (a.distanceAlong ?? 0) - (b.distanceAlong ?? 0));
}

export interface TrailSummary extends LatLng {
  id: number;
  name: string;
  network?: string;
  distanceKm?: number;
  from?: string;
  to?: string;
  sport: 'hiking' | 'cycling' | 'mountain-biking';
  distanceFromYou: number;
}

/** Named hiking, cycling and mountain bike routes near a point, from OpenStreetMap route relations. */
export async function trailsNear(ctx: ProviderContext, at: LatLng, radius = 15_000): Promise<TrailSummary[]> {
  const q = `[out:json][timeout:25];relation["type"="route"]["route"~"^(hiking|foot|bicycle|mtb)$"]["name"](around:${radius},${at.lat.toFixed(4)},${at.lon.toFixed(4)});out tags center 60;`;
  const res = await getJson<{ elements?: Array<{ id: number; center?: LatLng; tags?: Record<string, string> }> }>(ctx, 'OpenStreetMap trails', OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(q)}`,
  });
  const out: TrailSummary[] = [];
  for (const e of res.elements ?? []) {
    if (!e.center || !e.tags?.name) continue;
    const route = e.tags.route;
    const dist = Number.parseFloat((e.tags.distance ?? '').replace(',', '.'));
    out.push({
      id: e.id,
      name: e.tags.name,
      ...(e.tags.network ? { network: e.tags.network } : {}),
      ...(Number.isFinite(dist) ? { distanceKm: dist } : {}),
      ...(e.tags.from ? { from: e.tags.from } : {}),
      ...(e.tags.to ? { to: e.tags.to } : {}),
      sport: route === 'mtb' ? 'mountain-biking' : route === 'bicycle' ? 'cycling' : 'hiking',
      lat: e.center.lat,
      lon: e.center.lon,
      distanceFromYou: haversine(at, e.center),
    });
  }
  return out.sort((a, b) => a.distanceFromYou - b.distanceFromYou);
}

/** Joins way geometries into one line, flipping and ordering pieces so their ends meet. Exposed for tests. */
export function joinWays(ways: LatLng[][]): LatLng[] {
  const rest = ways.filter((w) => w.length > 1).map((w) => [...w]);
  if (!rest.length) return [];
  const line = rest.shift() as LatLng[];
  while (rest.length) {
    const head = line[0] as LatLng;
    const tail = line[line.length - 1] as LatLng;
    let best = 0;
    let bestD = Infinity;
    let mode: 'tail' | 'tail-rev' | 'head' | 'head-rev' = 'tail';
    rest.forEach((w, i) => {
      const a = w[0] as LatLng;
      const b = w[w.length - 1] as LatLng;
      for (const [d, m] of [
        [haversine(tail, a), 'tail'],
        [haversine(tail, b), 'tail-rev'],
        [haversine(head, b), 'head'],
        [haversine(head, a), 'head-rev'],
      ] as const) {
        if (d < bestD) {
          bestD = d;
          best = i;
          mode = m;
        }
      }
    });
    const w = rest.splice(best, 1)[0] as LatLng[];
    if (mode === 'tail') line.push(...w.slice(1));
    else if (mode === 'tail-rev') line.push(...w.reverse().slice(1));
    else if (mode === 'head') line.unshift(...w.slice(0, -1));
    else line.unshift(...w.reverse().slice(0, -1));
  }
  return line;
}

/** Full geometry of one OpenStreetMap route relation. */
export async function trailGeometry(ctx: ProviderContext, relationId: number): Promise<LatLng[]> {
  const q = `[out:json][timeout:25];relation(${Math.floor(relationId)});way(r);out geom;`;
  const res = await getJson<{ elements?: Array<{ type: string; geometry?: LatLng[] }> }>(ctx, 'OpenStreetMap trails', OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(q)}`,
  });
  return joinWays((res.elements ?? []).filter((e) => e.type === 'way' && e.geometry).map((e) => (e.geometry as LatLng[]).map((p) => ({ lat: p.lat, lon: p.lon }))));
}

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
