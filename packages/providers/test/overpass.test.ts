import { beforeEach, describe, expect, it } from 'vitest';
import { BUSY_MESSAGE, getJson, NO_ANSWER_MESSAGE, OVERPASS_ENDPOINTS, overpassQuery, poisAlongRoute, resetOverpassClient, type FetchLike } from '../src';

let clock = 0;
const waits: number[] = [];
beforeEach(() => {
  clock = 1_000_000;
  waits.length = 0;
  resetOverpassClient({ now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; } });
});

function fetchWith(answer: (url: string, n: number) => number | { status: number; body: unknown }) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const a = answer(url, calls.length);
    const r = typeof a === 'number' ? { status: a, body: { elements: [] } } : a;
    if (r.status === -1) throw new TypeError('Network request failed');
    return { ok: r.status < 400, status: r.status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  }) as FetchLike;
  return { ctx: { fetch: f, userAgent: 'test' }, calls };
}

describe('overpassQuery', () => {
  it('answers the same query from memory and shares one request between callers', async () => {
    const { ctx, calls } = fetchWith(() => 200);
    await Promise.all([overpassQuery(ctx, 'OSM', 'q1'), overpassQuery(ctx, 'OSM', 'q1')]);
    await overpassQuery(ctx, 'OSM', 'q1');
    expect(calls).toHaveLength(1);
    clock += 61 * 60_000;
    await overpassQuery(ctx, 'OSM', 'q1');
    expect(calls).toHaveLength(2);
  });

  it('switches to the other public server when one is busy, and leaves the busy one alone for a while', async () => {
    const { ctx, calls } = fetchWith((url) => (url === OVERPASS_ENDPOINTS[0] ? 429 : 200));
    await overpassQuery(ctx, 'OSM', 'a');
    await overpassQuery(ctx, 'OSM', 'b');
    expect(calls).toEqual([OVERPASS_ENDPOINTS[0], OVERPASS_ENDPOINTS[1], OVERPASS_ENDPOINTS[1]]);
    expect(waits).toHaveLength(0);
  });

  it('waits once and tries again when every server is busy, then says so in plain words', async () => {
    const { ctx, calls } = fetchWith(() => 429);
    await expect(overpassQuery(ctx, 'OSM', 'x')).rejects.toThrow(BUSY_MESSAGE);
    expect(waits).toEqual([15_000]);
    expect(calls).toHaveLength(4);

    // Both busy at first, free after the wait.
    resetOverpassClient();
    const ok = fetchWith((_, n) => (n <= 2 ? 429 : 200));
    await expect(overpassQuery(ok.ctx, 'OSM', 'y')).resolves.toEqual({ elements: [] });
  });

  it('uses the second server when the first cannot be reached, and does not retry real errors', async () => {
    const down = fetchWith((url) => (url === OVERPASS_ENDPOINTS[0] ? -1 : 200));
    await expect(overpassQuery(down.ctx, 'OSM', 'z')).resolves.toEqual({ elements: [] });
    resetOverpassClient();
    const bad = fetchWith(() => 400);
    await expect(overpassQuery(bad.ctx, 'OSM', 'bad')).rejects.toThrow('(400)');
    expect(bad.calls).toHaveLength(1);
  });

  it('sends one request at a time', async () => {
    let open = 0;
    let most = 0;
    const f = (async () => {
      open++;
      most = Math.max(most, open);
      await new Promise((r) => setTimeout(r, 5));
      open--;
      return { ok: true, status: 200, json: async () => ({ elements: [] }), text: async () => '' };
    }) as FetchLike;
    const ctx = { fetch: f, userAgent: 't' };
    await Promise.all(['1', '2', '3'].map((q) => overpassQuery(ctx, 'OSM', q)));
    expect(most).toBe(1);
  });

  it('finds places along a route through the client', async () => {
    const { ctx } = fetchWith(() => ({ status: 200, body: { elements: [{ id: 1, lat: 46.502, lon: 7.9, tags: { amenity: 'drinking_water' } }] } }));
    const pois = await poisAlongRoute(ctx, [{ lat: 46.5, lon: 7.9 }, { lat: 46.51, lon: 7.9 }], ['water']);
    expect(pois[0]?.kind).toBe('water');
  });

  it('treats a web page in place of data as a server that could not answer, and tries the other one', async () => {
    const html = (url: string) => ({
      ok: true,
      status: 200,
      json: async () => JSON.parse('<html><body>Too many requests</body></html>'),
      text: async () => '<html></html>',
      url,
    });
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      if (url === OVERPASS_ENDPOINTS[0]) return html(url);
      return { ok: true, status: 200, json: async () => ({ elements: [{ id: 7 }] }), text: async () => '' };
    }) as FetchLike;
    await expect(overpassQuery({ fetch: f, userAgent: 't' }, 'OSM', 'h1')).resolves.toEqual({ elements: [{ id: 7 }] });
    expect(calls).toEqual([OVERPASS_ENDPOINTS[0], OVERPASS_ENDPOINTS[1]]);

    resetOverpassClient();
    const both = (async (url: string) => html(url)) as FetchLike;
    await expect(overpassQuery({ fetch: both, userAgent: 't' }, 'OSM', 'h2')).rejects.toThrow(NO_ANSWER_MESSAGE);
  });

  it('turns a 406 web page from the main server into a plain message', async () => {
    const { ctx } = fetchWith(() => ({ status: 406, body: null }));
    await expect(overpassQuery(ctx, 'OSM', 'n')).rejects.toThrow(NO_ANSWER_MESSAGE);
  });
});

describe('getJson', () => {
  it('never shows the raw parser message for a web page', async () => {
    const f = (async () => ({ ok: true, status: 200, json: async () => JSON.parse('<!DOCTYPE html>'), text: async () => '' })) as FetchLike;
    const err = await getJson({ fetch: f, userAgent: 't' }, 'Overpass', 'https://x').catch((e: Error) => e);
    expect((err as Error).message).toBe('Overpass sent back a web page instead of data. Try again in a minute.');
    expect((err as { kind?: string }).kind).toBe('not-json');
  });
});
