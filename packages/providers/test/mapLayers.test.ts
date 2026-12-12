import { describe, expect, it } from 'vitest';
import { buildOverlayQuery, overlayRoutesInBox, parseFirmsCsv, previewTileUrl, RASTER_BASE_MAPS, rasterBaseMap, rasterStyle } from '../src/mapLayers';

describe('raster base maps', () => {
  it('every map has a unique id, attribution and a sane zoom range', () => {
    const ids = new Set(RASTER_BASE_MAPS.map((m) => m.id));
    expect(ids.size).toBe(RASTER_BASE_MAPS.length);
    for (const m of RASTER_BASE_MAPS) {
      expect(m.attribution.length).toBeGreaterThan(3);
      expect(m.maxZoom).toBeGreaterThan(m.minZoom);
      expect(m.template.startsWith('https://')).toBe(true);
      expect(m.template.includes('{key}')).toBe(Boolean(m.key));
    }
  });

  it('fills the key and tile numbers into the preview url', () => {
    const ch = rasterBaseMap('swisstopo')!;
    expect(previewTileUrl(ch)).toBe('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/12/2137/1445.jpeg');
    const nls = rasterBaseMap('nls')!;
    expect(previewTileUrl(nls, 'a b')).toContain('api-key=a%20b');
    const os = rasterBaseMap('os')!;
    expect(previewTileUrl(os, 'k', 18)).toContain('/16/');
  });

  it('builds a raster style that MapLibre can load', () => {
    const s = rasterStyle(rasterBaseMap('usgs')!);
    expect(s.version).toBe(8);
    expect(s.sources.base.tiles[0]).toContain('{z}/{y}/{x}');
    expect(s.layers.map((l) => l.id)).toEqual(['background', 'base']);
  });
});

describe('sport overlays', () => {
  it('queries the right route type inside the box', () => {
    const q = buildOverlayQuery('mtb', { west: 7, south: 46, east: 7.2, north: 46.1 });
    expect(q).toContain('"route"~"^mtb$"');
    expect(q).toContain('(46.0000,7.0000,46.1000,7.2000)');
  });

  it('skips boxes that are too big and turns ways into lines', async () => {
    let calls = 0;
    const ctx = {
      userAgent: 't',
      fetch: async () => {
        calls++;
        return {
          ok: true,
          status: 200,
          text: async () => '',
          json: async () => ({ elements: [{ type: 'way', id: 5, tags: { name: 'Path' }, geometry: [{ lat: 1, lon: 2 }, { lat: 1.1, lon: 2.1 }] }, { type: 'way', id: 6, geometry: [{ lat: 1, lon: 2 }] }] }),
        };
      },
    };
    expect(await overlayRoutesInBox(ctx, 'hiking', { west: 0, south: 0, east: 2, north: 2 })).toEqual([]);
    expect(calls).toBe(0);
    const lines = await overlayRoutesInBox(ctx, 'hiking', { west: 0, south: 0, east: 0.1, north: 0.1 });
    expect(lines).toEqual([{ id: 'w5', name: 'Path', points: [{ lat: 1, lon: 2 }, { lat: 1.1, lon: 2.1 }] }]);
  });
});

describe('wildfires', () => {
  it('parses the FIRMS csv', () => {
    const csv = 'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight\n21.5,72.9,330.1,0.4,0.4,2026-12-11,815,N,VIIRS,n,2.0NRT,290.2,5.3,D\n';
    const [f] = parseFirmsCsv(csv);
    expect(f).toMatchObject({ lat: 21.5, lon: 72.9, frp: 5.3, confidence: 'n' });
    expect(new Date(f!.at).toISOString()).toBe('2026-12-11T08:15:00.000Z');
  });

  it('reports a bad key in plain words', () => {
    expect(() => parseFirmsCsv('Invalid MAP_KEY.')).toThrow(/Check the key/);
  });
});
