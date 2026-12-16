import {
  cumulativeDistances,
  decodePolyline,
  encodePolyline,
  destination,
  estimateDifficulty,
  estimateDuration,
  matchCoversTrack,
  summarizeElevation,
  type LatLng,
  type Maneuver,
  type ManeuverType,
  type Sport,
  type TrackPoint,
} from '@tracking/core';
import { getJson, ProviderError, type ProviderContext } from './http';
import type { PlannedRoute, RouteRequest } from './routing';

/**
 * The free Valhalla route server run by FOSSGIS e.V. with OpenStreetMap data. It needs no key.
 * Its terms (fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen, checked Dec 2026) allow
 * use from apps with low traffic, at most one request per second, an identifying User-Agent,
 * OpenStreetMap attribution and a link to openstreetmap.org/fixthemap. They recommend that the
 * server address can be changed instead of being fixed in the app, so it is a setting.
 */
export const VALHALLA_DEFAULT_SERVER = 'https://valhalla1.openstreetmap.de';
export const VALHALLA_ATTRIBUTION = 'Routes by Valhalla on the FOSSGIS server, data © OpenStreetMap contributors';
export const OSM_FIX_THE_MAP = 'https://www.openstreetmap.org/fixthemap';

/** Valhalla costing model and options for each sport. */
export function valhallaCosting(sport: Sport): { costing: string; options?: Record<string, unknown> } {
  switch (sport) {
    case 'hiking':
    case 'trekking':
      // Allows mountain paths up to the hardest SAC scale; walking stays on easy ways.
      return { costing: 'pedestrian', options: { pedestrian: { max_hiking_difficulty: 6, use_hills: 0.5 } } };
    case 'walking':
    case 'running':
      return { costing: 'pedestrian' };
    case 'road-cycling':
      return { costing: 'bicycle', options: { bicycle: { bicycle_type: 'Road' } } };
    case 'gravel-cycling':
      return { costing: 'bicycle', options: { bicycle: { bicycle_type: 'Cross' } } };
    case 'mountain-biking':
      return { costing: 'bicycle', options: { bicycle: { bicycle_type: 'Mountain', use_hills: 0.5 } } };
    case 'two-wheeler':
      return { costing: 'motorcycle' };
    case 'car':
    case 'transit':
      return { costing: 'auto' };
  }
}

const TYPE: Record<number, ManeuverType> = {
  1: 'depart', 2: 'depart', 3: 'depart',
  4: 'arrive', 5: 'arrive', 6: 'arrive',
  7: 'straight', 8: 'straight', 17: 'straight', 22: 'straight', 25: 'straight',
  9: 'slight-right', 10: 'right', 11: 'sharp-right', 12: 'u-turn', 13: 'u-turn', 14: 'sharp-left', 15: 'left', 16: 'slight-left',
  18: 'keep-right', 20: 'keep-right', 23: 'keep-right', 37: 'keep-right',
  19: 'keep-left', 21: 'keep-left', 24: 'keep-left', 38: 'keep-left',
  26: 'roundabout',
};

export interface ValhallaManeuver {
  type: number;
  instruction?: string;
  street_names?: string[];
  begin_shape_index: number;
  roundabout_exit_count?: number;
}

export interface ValhallaTrip {
  legs: Array<{ shape: string; maneuvers?: ValhallaManeuver[]; elevation?: number[]; summary?: { length?: number; time?: number } }>;
  summary?: { length?: number; time?: number };
}

/** Puts heights sampled every `interval` metres onto the route's points. */
function withElevation(points: LatLng[], cum: number[], samples: number[] | undefined, interval: number): TrackPoint[] {
  if (!samples?.length) return points.map((p) => ({ lat: p.lat, lon: p.lon }));
  return points.map((p, i) => {
    const at = (cum[i] ?? 0) / interval;
    const lo = Math.min(Math.floor(at), samples.length - 1);
    const hi = Math.min(lo + 1, samples.length - 1);
    const a = samples[lo];
    const b = samples[hi];
    if (a === undefined || b === undefined) return { lat: p.lat, lon: p.lon };
    return { lat: p.lat, lon: p.lon, ele: a + (b - a) * (at - lo) };
  });
}

/** Turns one Valhalla trip into the app's route shape. */
export function parseValhallaTrip(trip: ValhallaTrip, sport: Sport, speedFactor = 1, interval = ELEVATION_INTERVAL): PlannedRoute {
  const coordinates: TrackPoint[] = [];
  const maneuvers: Maneuver[] = [];
  for (const leg of trip.legs) {
    const offset = coordinates.length === 0 ? 0 : coordinates.length - 1;
    const pts = decodePolyline(leg.shape, 6);
    const legCum = cumulativeDistances(pts);
    const withEle = withElevation(pts, legCum, leg.elevation, interval);
    coordinates.push(...(offset === 0 ? withEle : withEle.slice(1)));
    for (const m of leg.maneuvers ?? []) {
      const type = TYPE[m.type];
      if (!type) continue;
      const index = offset + m.begin_shape_index;
      // Arrivals at via points and departures after them are not real turns.
      if (type === 'arrive' && leg !== trip.legs[trip.legs.length - 1]) continue;
      if (type === 'depart' && maneuvers.length > 0) continue;
      maneuvers.push({
        type,
        index,
        distanceAlong: 0,
        ...(m.street_names?.[0] ? { wayName: m.street_names[0] } : {}),
        ...(m.roundabout_exit_count ? { exit: m.roundabout_exit_count } : {}),
        instruction: m.instruction ?? '',
      });
    }
  }
  const cum = cumulativeDistances(coordinates);
  for (const m of maneuvers) {
    m.index = Math.min(m.index, coordinates.length - 1);
    m.distanceAlong = cum[m.index] ?? 0;
  }
  const distance = cum[cum.length - 1] ?? 0;
  const elev = summarizeElevation(coordinates);
  return {
    coordinates,
    maneuvers,
    distance,
    duration: Math.round(estimateDuration(sport, distance, elev.gain, elev.loss) / speedFactor),
    gain: elev.gain,
    loss: elev.loss,
    maxEle: Number.isFinite(elev.max) ? elev.max : null,
    minEle: Number.isFinite(elev.min) ? elev.min : null,
    difficulty: estimateDifficulty(sport, distance, elev.gain),
    surfaces: [],
    wayTypes: [],
    segments: [],
    provider: 'valhalla',
  };
}

const ELEVATION_INTERVAL = 30;

/**
 * Stops for a loop of about `length` metres from `start`: two turning points that make a
 * triangle. Roads and paths are longer than straight lines, so the triangle is drawn smaller.
 * A different seed turns the loop to another direction.
 */
export function loopStops(start: LatLng, length: number, seed = 1): LatLng[] {
  const side = length / 3 / 1.3;
  const turn = (seed * 137.5) % 360;
  return [start, destination(start, turn, side), destination(start, turn + 60, side), start];
}

let lastRequest = 0;

/** Waits so requests to the shared server are at least a second apart, as its terms ask. */
async function politeDelay(signal?: AbortSignal): Promise<void> {
  const wait = lastRequest + 1100 - Date.now();
  if (wait > 0) {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, wait);
      signal?.addEventListener('abort', () => {
        clearTimeout(t);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      });
    });
  }
  lastRequest = Date.now();
}

/** Plans a route on a Valhalla server, by default the free FOSSGIS one. No key is needed. */
export async function planRouteValhalla(ctx: ProviderContext, req: RouteRequest, server = VALHALLA_DEFAULT_SERVER): Promise<PlannedRoute[]> {
  const roundTrip = req.roundTripLength !== undefined;
  if (!roundTrip && req.waypoints.length < 2) throw new ProviderError('Add a start and an end point.', undefined, 'Route server');
  const first = req.waypoints[0];
  if (!first) throw new ProviderError('Add a start point.', undefined, 'Route server');
  const stops = roundTrip ? loopStops(first, req.roundTripLength ?? 10_000, req.roundTripSeed ?? 1) : req.waypoints;
  const { costing, options } = valhallaCosting(req.sport);
  const makeBody = (c: string): Record<string, unknown> => ({
    locations: stops.map((p, i) => ({ lat: p.lat, lon: p.lon, type: i === 0 || i === stops.length - 1 ? 'break' : 'through' })),
    costing: c,
    ...(options && c === costing ? { costing_options: options } : {}),
    directions_options: { units: 'kilometers', language: 'en-US' },
    elevation_interval: ELEVATION_INTERVAL,
    ...(req.alternatives && !roundTrip && req.waypoints.length === 2 ? { alternates: 2 } : {}),
  });
  const base = server.replace(/\/+$/, '');
  const send = async (c: string) => {
    await politeDelay(ctx.signal);
    return getJson<{ trip?: ValhallaTrip; alternates?: Array<{ trip?: ValhallaTrip }> }>(ctx, 'Route server', `${base}/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(makeBody(c)),
    });
  };
  let res: { trip?: ValhallaTrip; alternates?: Array<{ trip?: ValhallaTrip }> };
  try {
    try {
      res = await send(costing);
    } catch (e) {
      // A server without the motorcycle model still routes two-wheelers on the car network.
      if (costing === 'motorcycle' && e instanceof ProviderError && e.status === 400) res = await send('auto');
      else throw e;
    }
  } catch (e) {
    if (e instanceof ProviderError && e.status === 400) {
      throw new ProviderError('No route was found between these points. Try moving a point closer to a road or path.', 400, 'Route server');
    }
    if (e instanceof ProviderError && e.status === 429) {
      throw new ProviderError('The free route server is busy. Wait a moment and try again, or add your own openrouteservice key in Settings.', 429, 'Route server');
    }
    throw e;
  }
  const trips = [res.trip, ...(res.alternates ?? []).map((a) => a.trip)].filter((t): t is ValhallaTrip => !!t?.legs?.length);
  if (!trips.length) throw new ProviderError('No route was found between these points.', undefined, 'Route server');
  return trips.map((t) => parseValhallaTrip(t, req.sport, req.speedFactor ?? 1));
}

/** Most points sent for one recorded segment. The public server limits trace length. */
const MATCH_MAX_POINTS = 2500;

/**
 * Matches recorded GPS segments to the road and path network with Valhalla's trace_route
 * ("map matching"), so the line follows the streets you rode instead of cutting corners
 * between fixes. Each recorded segment is matched on its own; a segment that cannot be
 * matched keeps its GPS line. Returns one line per segment and how many were matched.
 */
export async function matchToRoads(
  ctx: ProviderContext,
  segments: ReadonlyArray<readonly LatLng[]>,
  sport: Sport,
  server = VALHALLA_DEFAULT_SERVER,
): Promise<{ segments: LatLng[][]; matched: number }> {
  const { costing, options } = valhallaCosting(sport);
  const base = server.replace(/\/+$/, '');
  const out: LatLng[][] = [];
  let matched = 0;
  let lastError: unknown = null;
  let partial = false;
  for (const seg of segments) {
    if (seg.length < 2) continue;
    // Drop points closer than 3 m to the last kept one, then thin evenly to the server's limit.
    const kept: LatLng[] = [];
    for (const p of seg) {
      const last = kept[kept.length - 1];
      if (!last || Math.abs(last.lat - p.lat) + Math.abs(last.lon - p.lon) > 0.00003) kept.push({ lat: p.lat, lon: p.lon });
    }
    const step = Math.ceil(kept.length / MATCH_MAX_POINTS);
    const shape = step > 1 ? kept.filter((_, i) => i % step === 0 || i === kept.length - 1) : kept;
    if (shape.length < 2) {
      out.push(seg.map((p) => ({ lat: p.lat, lon: p.lon })));
      continue;
    }
    const body = (c: string) =>
      JSON.stringify({
        encoded_polyline: encodePolyline(shape, 6),
        costing: c,
        ...(options && c === costing ? { costing_options: options } : {}),
        shape_match: 'map_snap',
        trace_options: { search_radius: 35, gps_accuracy: 12, breakage_distance: 3000 },
        directions_type: 'none',
      });
    const send = async (c: string) => {
      await politeDelay(ctx.signal);
      return getJson<{ trip?: ValhallaTrip }>(ctx, 'Route server', `${base}/trace_route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body(c),
      });
    };
    try {
      let res: { trip?: ValhallaTrip };
      try {
        res = await send(costing);
      } catch (e) {
        if (costing === 'motorcycle' && e instanceof ProviderError && e.status === 400) res = await send('auto');
        else throw e;
      }
      const line = (res.trip?.legs ?? []).flatMap((l) => decodePolyline(l.shape, 6));
      if (line.length < 2) throw new ProviderError('No matched line came back.', undefined, 'Route server');
      // Only part of the walk may be near a road; a line that leaves out the rest would hide it.
      if (!matchCoversTrack(seg, line)) {
        partial = true;
        throw new ProviderError('Only part of the recording is near a road or path.', undefined, 'Route server');
      }
      out.push(line);
      matched++;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      lastError = e;
      out.push(seg.map((p) => ({ lat: p.lat, lon: p.lon })));
    }
  }
  if (!matched) {
    if (partial) {
      throw new ProviderError(
        "This recording couldn't be matched to roads: only part of it is near a road or path in OpenStreetMap. The line is kept as recorded.",
        undefined,
        'Route server',
      );
    }
    if (lastError instanceof ProviderError && lastError.status === 400) {
      throw new ProviderError("This recording couldn't be matched to roads. It may be off the road and path network in OpenStreetMap.", 400, 'Route server');
    }
    if (lastError instanceof ProviderError && lastError.status === 429) {
      throw new ProviderError('The free route server is busy. Wait a moment and try again.', 429, 'Route server');
    }
    throw lastError ?? new ProviderError('There was nothing to match.', undefined, 'Route server');
  }
  return { segments: out, matched };
}
