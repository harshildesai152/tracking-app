import { describe, expect, it } from 'vitest';
import { buildPoiQuery, describeWeather, getElevations, joinWays, parseForecast, parseOrsFeature, planRoute, ProviderError, searchPlaces, windFrom, type FetchLike } from '../src';

function fakeFetch(handler: (url: string, body?: string) => { status?: number; body: unknown }): FetchLike & { calls: Array<{ url: string; headers?: Record<string, string>; body?: string }> } {
  const calls: Array<{ url: string; headers?: Record<string, string>; body?: string }> = [];
  const f = (async (url: string, init?: { headers?: Record<string, string>; body?: string }) => {
    calls.push({ url, headers: init?.headers, body: init?.body });
    const r = handler(url, init?.body);
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  }) as FetchLike & { calls: typeof calls };
  f.calls = calls;
  return f;
}

const orsFeature = {
  geometry: { coordinates: [[7.9, 46.5, 1000], [7.9, 46.505, 1040], [7.905, 46.505, 1050], [7.905, 46.51, 1020]] },
  properties: {
    summary: { distance: 1500, duration: 1200 },
    ascent: 50,
    descent: 30,
    segments: [
      { steps: [
        { distance: 550, type: 11, instruction: 'Head north', name: '-', way_points: [0, 1] },
        { distance: 380, type: 1, instruction: 'Turn right onto Ridge Trail', name: 'Ridge Trail', way_points: [1, 2] },
        { distance: 0, type: 10, instruction: 'Arrive at waypoint', name: '-', way_points: [2, 2] },
      ] },
      { steps: [
        { distance: 560, type: 0, instruction: 'Turn left', name: '-', way_points: [2, 3] },
        { distance: 0, type: 10, instruction: 'Arrive', name: '-', way_points: [3, 3] },
      ] },
    ],
    extras: {
      surface: { values: [[0, 2, 10], [2, 3, 3]] as Array<[number, number, number]>, summary: [{ value: 10, distance: 930, amount: 62 }, { value: 3, distance: 570, amount: 38 }] },
      waytypes: { values: [[0, 3, 4]] as Array<[number, number, number]>, summary: [{ value: 4, distance: 1500, amount: 100 }] },
    },
  },
};

describe('openrouteservice', () => {
  it('turns a feature into a route with maneuvers, surfaces and elevation', () => {
    const r = parseOrsFeature(orsFeature, 'hiking');
    expect(r.coordinates).toHaveLength(4);
    expect(r.coordinates[1]?.ele).toBe(1040);
    expect(r.maneuvers.map((m) => m.type)).toEqual(['depart', 'right', 'left', 'arrive']);
    expect(r.maneuvers[1]?.wayName).toBe('Ridge Trail');
    expect(r.gain).toBe(50);
    expect(r.surfaces[0]).toMatchObject({ label: 'Gravel', percent: 62 });
    expect(r.wayTypes[0]?.label).toBe('Path');
    expect(r.segments[0]).toMatchObject({ surface: 'Gravel', wayType: 'Path' });
    expect(r.duration).toBeGreaterThan(20 * 60_000);
  });

  it('asks for a key instead of calling the service without one', async () => {
    const f = fakeFetch(() => ({ body: {} }));
    await expect(planRoute({ fetch: f, userAgent: 'test' }, '', { sport: 'hiking', waypoints: [] })).rejects.toBeInstanceOf(ProviderError);
    expect(f.calls).toHaveLength(0);
  });

  it('sends the right profile and options, and explains auth errors', async () => {
    const f = fakeFetch((url) => (url.includes('cycling-mountain') ? { body: { features: [orsFeature] } } : { status: 403, body: { error: 'Access to this API has been disallowed' } }));
    const ctx = { fetch: f, userAgent: 'test' };
    const wp = [{ lat: 46.5, lon: 7.9 }, { lat: 46.51, lon: 7.905 }];
    const routes = await planRoute(ctx, 'KEY', { sport: 'mountain-biking', waypoints: wp, alternatives: true });
    expect(routes).toHaveLength(1);
    expect(f.calls[0]?.headers?.Authorization).toBe('KEY');
    const body = JSON.parse(f.calls[0]?.body ?? '{}');
    expect(body.coordinates).toEqual([[7.9, 46.5], [7.905, 46.51]]);
    expect(body.alternative_routes.target_count).toBe(3);
    await expect(planRoute(ctx, 'KEY', { sport: 'hiking', waypoints: wp })).rejects.toThrow(/403.*Check the API key/);
    await planRoute({ fetch: fakeFetch(() => ({ body: { features: [orsFeature] } })), userAgent: 't' }, 'K', { sport: 'hiking', waypoints: wp.slice(0, 1), roundTripLength: 8000 });
  });
});

describe('weather and elevation', () => {
  it('parses an Open-Meteo forecast', () => {
    const f = parseForecast({
      timezone: 'Europe/Zurich',
      current: { time: '2026-12-12T10:00', temperature_2m: 3.2, weather_code: 2, wind_speed_10m: 14, wind_direction_10m: 270, wind_gusts_10m: 30 },
      hourly: { time: ['2026-12-12T10:00', '2026-12-12T11:00'], temperature_2m: [3, 4], precipitation_probability: [0, 10], weather_code: [2, 3], wind_speed_10m: [14, 16], wind_direction_10m: [270, 280], wind_gusts_10m: [30, 32], uv_index: [1, 1.5] },
      daily: { time: ['2026-12-12'], sunrise: ['2026-12-12T08:05'], sunset: ['2026-12-12T16:40'], temperature_2m_max: [5], temperature_2m_min: [-2], precipitation_sum: [0], weather_code: [3] },
    });
    expect(f.current.temperature).toBe(3.2);
    expect(f.hourly[1]?.precipitationProbability).toBe(10);
    expect(f.daily[0]?.sunset).toBe('2026-12-12T16:40');
    expect(describeWeather(2).label).toBe('Partly cloudy');
    expect(windFrom(270)).toBe('W');
    expect(windFrom(350)).toBe('N');
  });

  it('fetches elevations in chunks of 100', async () => {
    const f = fakeFetch((url) => ({ body: { elevation: new URL(url).searchParams.get('latitude')!.split(',').map(() => 500) } }));
    const pts = Array.from({ length: 250 }, (_, i) => ({ lat: 46 + i * 0.001, lon: 8 }));
    const e = await getElevations({ fetch: f, userAgent: 't' }, pts);
    expect(e).toHaveLength(250);
    expect(f.calls).toHaveLength(3);
  });
});

describe('search and OpenStreetMap', () => {
  it('maps Photon results and skips short queries', async () => {
    const f = fakeFetch(() => ({ body: { features: [{ geometry: { coordinates: [7.86, 46.68] }, properties: { osm_id: 1, osm_type: 'N', name: 'Interlaken', state: 'Bern', country: 'Switzerland', osm_value: 'town' } }] } }));
    const ctx = { fetch: f, userAgent: 'Tracking App test' };
    expect(await searchPlaces(ctx, 'i')).toEqual([]);
    const r = await searchPlaces(ctx, 'Interlaken', { lat: 46.6, lon: 7.9 });
    expect(r[0]).toMatchObject({ name: 'Interlaken', detail: 'Bern, Switzerland', lat: 46.68 });
    expect(f.calls[0]?.headers?.['User-Agent']).toBe('Tracking App test');
  });

  it('builds a POI query around the line', () => {
    const q = buildPoiQuery([{ lat: 46.5, lon: 7.9 }, { lat: 46.51, lon: 7.91 }], ['water'], 200);
    expect(q).toContain('node["amenity"="drinking_water"](around:200,46.50000,7.90000,46.51000,7.91000);');
  });

  it('joins route relation ways in order, flipping reversed ones', () => {
    const a = { lat: 0, lon: 0 }, b = { lat: 0, lon: 0.01 }, c = { lat: 0, lon: 0.02 }, d = { lat: 0, lon: 0.03 };
    expect(joinWays([[b, c], [d, c], [a, b]])).toEqual([a, b, c, d]);
  });
});
