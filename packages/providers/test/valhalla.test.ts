import { encodePolyline } from '@tracking/core';
import { describe, expect, it } from 'vitest';
import { loopStops, matchToRoads, planRouteAny, planRouteValhalla, valhallaCosting, type FetchLike } from '../src';

function fakeFetch(handler: (url: string, body: Record<string, unknown>) => { status?: number; body: unknown }) {
  const calls: Array<{ url: string; headers?: Record<string, string>; body: Record<string, unknown> }> = [];
  const f = (async (url: string, init?: { headers?: Record<string, string>; body?: string }) => {
    const body = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
    calls.push({ url, headers: init?.headers, body });
    const r = handler(url, body);
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  }) as FetchLike;
  return { f, calls };
}

const legA = [
  { lat: 21.17, lon: 72.83 },
  { lat: 21.175, lon: 72.83 },
  { lat: 21.175, lon: 72.835 },
];
const legB = [
  { lat: 21.175, lon: 72.835 },
  { lat: 21.18, lon: 72.835 },
];
const trip = {
  legs: [
    {
      shape: encodePolyline(legA, 6),
      elevation: Array.from({ length: 40 }, (_, i) => 10 + i),
      maneuvers: [
        { type: 1, instruction: 'Walk north.', begin_shape_index: 0 },
        { type: 10, instruction: 'Turn right onto Ring Road.', street_names: ['Ring Road'], begin_shape_index: 1 },
        { type: 4, instruction: 'You have arrived at your stop.', begin_shape_index: 2 },
      ],
    },
    {
      shape: encodePolyline(legB, 6),
      maneuvers: [
        { type: 1, instruction: 'Walk north.', begin_shape_index: 0 },
        { type: 4, instruction: 'You have arrived.', begin_shape_index: 1 },
      ],
    },
  ],
};

describe('Valhalla (keyless routing)', () => {
  it('plans without a key, joins legs and keeps only real turns', async () => {
    const { f, calls } = fakeFetch(() => ({ body: { trip } }));
    const [r] = await planRouteAny({ fetch: f, userAgent: 'TestApp/1' }, '', { sport: 'hiking', waypoints: [legA[0]!, legA[2]!, legB[1]!] });
    expect(calls[0]?.url).toBe('https://valhalla1.openstreetmap.de/route');
    expect(calls[0]?.headers?.['User-Agent']).toBe('TestApp/1');
    expect(calls[0]?.body.costing).toBe('pedestrian');
    expect(r?.provider).toBe('valhalla');
    expect(r?.coordinates).toHaveLength(4);
    expect(r?.distance).toBeGreaterThan(1500);
    expect(r?.maneuvers.map((m) => m.type)).toEqual(['depart', 'right', 'arrive']);
    expect(r?.maneuvers[1]?.wayName).toBe('Ring Road');
    expect(r?.maneuvers[2]?.index).toBe(3);
    expect(r?.gain).toBeGreaterThan(0);
  });

  it('uses the server set in Settings', async () => {
    const { f, calls } = fakeFetch(() => ({ body: { trip } }));
    await planRouteValhalla({ fetch: f, userAgent: 't' }, { sport: 'car', waypoints: [legA[0]!, legB[1]!] }, 'https://example.org/valhalla/');
    expect(calls[0]?.url).toBe('https://example.org/valhalla/route');
    expect(calls[0]?.body.costing).toBe('auto');
  });

  it('falls back to the car network when the server has no motorcycle model', async () => {
    const { f, calls } = fakeFetch((_, body) => (body.costing === 'motorcycle' ? { status: 400, body: { error: 'No costing method found' } } : { body: { trip } }));
    const routes = await planRouteValhalla({ fetch: f, userAgent: 't' }, { sport: 'two-wheeler', waypoints: [legA[0]!, legB[1]!] });
    expect(routes).toHaveLength(1);
    expect(calls.map((c) => c.body.costing)).toEqual(['motorcycle', 'auto']);
  });

  it('makes a loop through two turning points and back', async () => {
    const stops = loopStops(legA[0]!, 9000, 2);
    expect(stops).toHaveLength(4);
    expect(stops[3]).toEqual(stops[0]);
    const { f, calls } = fakeFetch(() => ({ body: { trip } }));
    await planRouteValhalla({ fetch: f, userAgent: 't' }, { sport: 'road-cycling', waypoints: [legA[0]!], roundTripLength: 9000, roundTripSeed: 2 });
    expect((calls[0]?.body.locations as unknown[]).length).toBe(4);
    expect(valhallaCosting('mountain-biking').options).toMatchObject({ bicycle: { bicycle_type: 'Mountain' } });
  });

  it('explains when no route is found', async () => {
    const { f } = fakeFetch(() => ({ status: 400, body: { error: 'No path could be found for input' } }));
    await expect(planRouteValhalla({ fetch: f, userAgent: 't' }, { sport: 'walking', waypoints: [legA[0]!, legB[1]!] })).rejects.toThrow(/No route was found/);
  });
});

describe('matchToRoads', () => {
  const gps = [
    [
      { lat: 21.17, lon: 72.83 },
      { lat: 21.1712, lon: 72.8304 },
      { lat: 21.175, lon: 72.8331 },
      { lat: 21.175, lon: 72.835 },
    ],
    [{ lat: 21.18, lon: 72.84 }],
  ];

  it('asks trace_route for each segment and returns the matched line', async () => {
    const snapped = encodePolyline(legA, 6);
    const { f, calls } = fakeFetch(() => ({ body: { trip: { legs: [{ shape: snapped }] } } }));
    const r = await matchToRoads({ fetch: f, userAgent: 't' }, gps, 'two-wheeler', 'https://example.test/');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://example.test/trace_route');
    expect(calls[0]?.body.costing).toBe('motorcycle');
    expect(calls[0]?.body.shape_match).toBe('map_snap');
    expect(r.matched).toBe(1);
    expect(r.segments[0]?.length).toBe(legA.length);
  }, 10_000);

  it('keeps the GPS line when the match covers only part of the recording', async () => {
    const snapped = encodePolyline(legA.slice(0, 2), 6);
    const { f } = fakeFetch(() => ({ body: { trip: { legs: [{ shape: snapped }] } } }));
    await expect(matchToRoads({ fetch: f, userAgent: 't' }, gps, 'walking', 'https://example.test')).rejects.toThrow('only part of it');
  }, 10_000);

  it('keeps the GPS line when matching fails, and explains when nothing matched', async () => {
    const { f } = fakeFetch(() => ({ status: 400, body: { error: 'Map Match algorithm failed to find path' } }));
    await expect(matchToRoads({ fetch: f, userAgent: 't' }, gps, 'car', 'https://example.test')).rejects.toThrow("couldn't be matched to roads");
  }, 10_000);
});
