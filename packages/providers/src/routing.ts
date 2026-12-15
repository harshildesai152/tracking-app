import {
  cumulativeDistances,
  estimateDifficulty,
  estimateDuration,
  summarizeElevation,
  type Difficulty,
  type LatLng,
  type Maneuver,
  type ManeuverType,
  type Sport,
  type TrackPoint,
} from '@tracking/core';
import { getJson, ProviderError, type ProviderContext } from './http';
import { planRouteValhalla } from './valhalla';

/** openrouteservice profile used for each sport. */
export const ORS_PROFILE: Record<Sport, string> = {
  hiking: 'foot-hiking',
  trekking: 'foot-hiking',
  walking: 'foot-walking',
  running: 'foot-walking',
  'road-cycling': 'cycling-road',
  'gravel-cycling': 'cycling-regular',
  'mountain-biking': 'cycling-mountain',
  // openrouteservice has no motorbike profile, so two-wheelers use the car road network.
  car: 'driving-car',
  'two-wheeler': 'driving-car',
  // Train or bus recordings are never planned; this only fills the table.
  transit: 'driving-car',
};

/** openrouteservice limits a route to this many metres between first and last point. */
export const ORS_MAX_DISTANCE = 6_000_000;

const ORS_SURFACE = [
  'Unknown', 'Paved', 'Unpaved', 'Asphalt', 'Concrete', 'Cobblestone', 'Metal', 'Wood', 'Compacted gravel',
  'Fine gravel', 'Gravel', 'Dirt', 'Ground', 'Ice', 'Paving stones', 'Sand', 'Woodchips', 'Grass', 'Grass paver',
];
const ORS_WAYTYPE = ['Unknown', 'Main road', 'Road', 'Street', 'Path', 'Track', 'Cycleway', 'Footway', 'Steps', 'Ferry', 'Construction'];

const ORS_STEP: Record<number, ManeuverType> = {
  0: 'left', 1: 'right', 2: 'sharp-left', 3: 'sharp-right', 4: 'slight-left', 5: 'slight-right', 6: 'straight',
  7: 'roundabout', 8: 'roundabout', 9: 'u-turn', 10: 'arrive', 11: 'depart', 12: 'keep-left', 13: 'keep-right',
};

export interface Breakdown {
  label: string;
  distance: number;
  /** Share of the route, 0 to 100. */
  percent: number;
}

export interface PlannedRoute {
  coordinates: TrackPoint[];
  maneuvers: Maneuver[];
  distance: number;
  duration: number;
  gain: number;
  loss: number;
  maxEle: number | null;
  minEle: number | null;
  difficulty: Difficulty;
  surfaces: Breakdown[];
  wayTypes: Breakdown[];
  /** Per-segment surface labels, by coordinate index range. */
  segments: Array<{ fromIndex: number; toIndex: number; surface?: string; wayType?: string; distance: number }>;
  provider: 'openrouteservice' | 'valhalla';
}

export interface OrsExtra {
  values: Array<[number, number, number]>;
  summary?: Array<{ value: number; distance: number; amount: number }>;
}

export interface OrsFeature {
  geometry: { coordinates: number[][] };
  properties: {
    summary?: { distance?: number; duration?: number };
    ascent?: number;
    descent?: number;
    segments?: Array<{ steps?: Array<{ distance: number; type: number; instruction: string; name: string; way_points: number[]; exit_number?: number }> }>;
    extras?: Record<string, OrsExtra>;
  };
}

function breakdown(extra: OrsExtra | undefined, names: string[]): Breakdown[] {
  if (!extra?.summary) return [];
  const merged = new Map<string, { distance: number; percent: number }>();
  for (const s of extra.summary) {
    const label = names[s.value] ?? 'Unknown';
    const cur = merged.get(label) ?? { distance: 0, percent: 0 };
    merged.set(label, { distance: cur.distance + s.distance, percent: cur.percent + s.amount });
  }
  return [...merged.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.distance - a.distance);
}

/** Turns one openrouteservice GeoJSON feature into the app's route shape. */
export function parseOrsFeature(f: OrsFeature, sport: Sport, speedFactor = 1): PlannedRoute {
  const coordinates: TrackPoint[] = f.geometry.coordinates.map((c) => ({ lon: c[0] ?? 0, lat: c[1] ?? 0, ...(c[2] !== undefined ? { ele: c[2] } : {}) }));
  const cum = cumulativeDistances(coordinates);
  const maneuvers: Maneuver[] = [];
  for (const seg of f.properties.segments ?? []) {
    for (const st of seg.steps ?? []) {
      const type = ORS_STEP[st.type] ?? 'straight';
      // Intermediate "arrive" steps at via points are not real turns.
      if (type === 'arrive' && (st.way_points[0] ?? 0) < coordinates.length - 1) continue;
      if (type === 'depart' && maneuvers.length > 0) continue;
      const index = Math.min(st.way_points[0] ?? 0, coordinates.length - 1);
      maneuvers.push({
        type,
        index,
        distanceAlong: cum[index] ?? 0,
        ...(st.name && st.name !== '-' ? { wayName: st.name } : {}),
        ...(st.exit_number ? { exit: st.exit_number } : {}),
        instruction: st.instruction,
      });
    }
  }
  const distance = f.properties.summary?.distance ?? cum[cum.length - 1] ?? 0;
  const elev = summarizeElevation(coordinates);
  const gain = f.properties.ascent ?? elev.gain;
  const loss = f.properties.descent ?? elev.loss;
  const surfaceValues = f.properties.extras?.surface?.values ?? [];
  const wayValues = f.properties.extras?.waytypes?.values ?? [];
  const segments = surfaceValues.map(([from, to, v]) => {
    const w = wayValues.find(([a, b]) => a <= from && b >= to);
    return {
      fromIndex: from,
      toIndex: to,
      surface: ORS_SURFACE[v] ?? 'Unknown',
      ...(w ? { wayType: ORS_WAYTYPE[w[2]] ?? 'Unknown' } : {}),
      distance: (cum[to] ?? 0) - (cum[from] ?? 0),
    };
  });
  return {
    coordinates,
    maneuvers,
    distance,
    duration: Math.round(estimateDuration(sport, distance, gain, loss) / speedFactor),
    gain,
    loss,
    maxEle: Number.isFinite(elev.max) ? elev.max : null,
    minEle: Number.isFinite(elev.min) ? elev.min : null,
    difficulty: estimateDifficulty(sport, distance, gain),
    surfaces: breakdown(f.properties.extras?.surface, ORS_SURFACE),
    wayTypes: breakdown(f.properties.extras?.waytypes, ORS_WAYTYPE),
    segments,
    provider: 'openrouteservice',
  };
}

export interface RouteRequest {
  sport: Sport;
  waypoints: LatLng[];
  /** Ask for up to two alternatives. Only works with exactly two waypoints. */
  alternatives?: boolean;
  /** Plan a round trip of about this many metres from the first waypoint instead of A to B. */
  roundTripLength?: number;
  roundTripSeed?: number;
  speedFactor?: number;
}

/** Plans a route with openrouteservice. Needs the user's own free API key. */
export async function planRoute(ctx: ProviderContext, apiKey: string, req: RouteRequest): Promise<PlannedRoute[]> {
  if (!apiKey) throw new ProviderError('Add your free openrouteservice key in Settings to plan routes.', 401, 'openrouteservice');
  const roundTrip = req.roundTripLength !== undefined;
  if (!roundTrip && req.waypoints.length < 2) throw new ProviderError('Add a start and an end point.', undefined, 'openrouteservice');
  if (roundTrip && req.waypoints.length < 1) throw new ProviderError('Add a start point.', undefined, 'openrouteservice');
  const body: Record<string, unknown> = {
    coordinates: (roundTrip ? req.waypoints.slice(0, 1) : req.waypoints).map((p) => [p.lon, p.lat]),
    elevation: true,
    instructions: true,
    instructions_format: 'text',
    extra_info: ['surface', 'waytype', 'steepness'],
    units: 'm',
    language: 'en',
  };
  if (roundTrip) body.options = { round_trip: { length: Math.round(req.roundTripLength ?? 10_000), points: 4, seed: req.roundTripSeed ?? 1 } };
  else if (req.alternatives && req.waypoints.length === 2) body.alternative_routes = { target_count: 3, share_factor: 0.6, weight_factor: 1.6 };
  const res = await getJson<{ features?: OrsFeature[] }>(ctx, 'openrouteservice', `https://api.openrouteservice.org/v2/directions/${ORS_PROFILE[req.sport]}/geojson`, {
    method: 'POST',
    headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/geo+json, application/json' },
    body: JSON.stringify(body),
  });
  const features = res.features ?? [];
  if (!features.length) throw new ProviderError('No route was found between these points.', undefined, 'openrouteservice');
  return features.map((f) => parseOrsFeature(f, req.sport, req.speedFactor ?? 1));
}

/**
 * Plans with the user's own openrouteservice key when there is one, and otherwise with the
 * free keyless Valhalla server, so routes work out of the box.
 */
export async function planRouteAny(ctx: ProviderContext, apiKey: string, req: RouteRequest, valhallaServer?: string): Promise<PlannedRoute[]> {
  if (apiKey) return planRoute(ctx, apiKey, req);
  return planRouteValhalla(ctx, req, valhallaServer || undefined);
}
