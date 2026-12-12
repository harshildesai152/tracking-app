import { latToTileY, lonToTileX, type BBox, type LatLng } from '@tracking/core';
import { getJson, ProviderError, type ProviderContext } from './http';

/**
 * Extra base maps. Each one was checked against its provider's published terms (Dec 2026):
 * free to show in an app with the attribution below. Three need the user's own free key,
 * which the app keeps in secure storage. None of them may be bulk-downloaded, so offline
 * downloads stay on the default map.
 */
export type MapKeyId = 'esri' | 'os' | 'nls' | 'firms';

export interface RasterBaseMap {
  id: string;
  label: string;
  /** Where the map has detail, shown under its name. */
  region: string;
  template: string;
  attribution: string;
  minZoom: number;
  maxZoom: number;
  key?: MapKeyId;
  /** A spot inside the covered area, used for the preview tile. */
  sample: LatLng;
  /** Format of the tile files, so the preview can be shown. */
  format: 'png' | 'jpeg';
}

export const RASTER_BASE_MAPS: readonly RasterBaseMap[] = [
  {
    id: 'satellite',
    label: 'Satellite',
    region: 'Worldwide',
    template: 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token={key}',
    attribution: 'Powered by Esri. Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    minZoom: 0,
    maxZoom: 19,
    key: 'esri',
    sample: { lat: 46.55, lon: 7.98 },
    format: 'jpeg',
  },
  {
    id: 'os',
    label: 'Ordnance Survey',
    region: 'Great Britain',
    template: 'https://api.os.uk/maps/raster/v1/zxy/Outdoor_3857/{z}/{x}/{y}.png?key={key}',
    attribution: 'Contains OS data © Crown copyright and database rights',
    // Levels 7 to 16 are the free OpenData tier.
    minZoom: 7,
    maxZoom: 16,
    key: 'os',
    sample: { lat: 54.45, lon: -3.08 },
    format: 'png',
  },
  {
    id: 'swisstopo',
    label: 'Swisstopo',
    region: 'Switzerland',
    template: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    attribution: '© swisstopo',
    minZoom: 0,
    maxZoom: 18,
    sample: { lat: 46.69, lon: 7.86 },
    format: 'jpeg',
  },
  {
    id: 'ign',
    label: 'IGN',
    region: 'France',
    template:
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png',
    attribution: '© IGN Géoplateforme, Etalab Open Licence',
    minZoom: 0,
    maxZoom: 18,
    sample: { lat: 45.92, lon: 6.87 },
    format: 'png',
  },
  {
    id: 'usgs',
    label: 'USGS',
    region: 'United States',
    template: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Map services and data from U.S. Geological Survey, National Geospatial Program',
    minZoom: 0,
    maxZoom: 16,
    sample: { lat: 37.75, lon: -119.59 },
    format: 'jpeg',
  },
  {
    id: 'kartverket',
    label: 'Kartverket',
    region: 'Norway',
    template: 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png',
    attribution: '© Kartverket, CC BY 4.0',
    minZoom: 0,
    maxZoom: 18,
    sample: { lat: 60.39, lon: 5.32 },
    format: 'png',
  },
  {
    id: 'nls',
    label: 'NLS Map',
    region: 'Finland',
    template: 'https://avoin-karttakuva.maanmittauslaitos.fi/avoin/wmts/1.0.0/maastokartta/default/WGS84_Pseudo-Mercator/{z}/{y}/{x}.png?api-key={key}',
    attribution: '© National Land Survey of Finland, CC BY 4.0',
    minZoom: 0,
    maxZoom: 16,
    key: 'nls',
    sample: { lat: 60.3, lon: 24.5 },
    format: 'png',
  },
  {
    id: 'dtk',
    label: 'DTK',
    region: 'Germany',
    template: 'https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png',
    attribution: '© BKG (2026) dl-de/by-2-0',
    minZoom: 0,
    maxZoom: 18,
    sample: { lat: 47.49, lon: 11.1 },
    format: 'png',
  },
];

export type BaseMapId = 'default' | (typeof RASTER_BASE_MAPS)[number]['id'];

export function rasterBaseMap(id: string): RasterBaseMap | undefined {
  return RASTER_BASE_MAPS.find((m) => m.id === id);
}

/** The tile URL template for MapLibre, with the user's key filled in. Keys are URL-encoded. */
export function rasterTemplate(map: RasterBaseMap, key = ''): string {
  return map.template.replace('{key}', encodeURIComponent(key));
}

/** One tile at the map's sample spot, used as a real preview in the layers sheet. */
export function previewTileUrl(map: RasterBaseMap, key = '', z = 12): string {
  const zoom = Math.min(Math.max(z, map.minZoom), map.maxZoom);
  const x = lonToTileX(map.sample.lon, zoom);
  const y = latToTileY(map.sample.lat, zoom);
  return rasterTemplate(map, key).replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y));
}

/** A complete MapLibre style that shows one raster base map. */
export function rasterStyle(map: RasterBaseMap, key = '', background = '#EEEEE6') {
  return {
    version: 8 as const,
    sources: {
      base: {
        type: 'raster' as const,
        tiles: [rasterTemplate(map, key)],
        tileSize: 256,
        minzoom: map.minZoom,
        maxzoom: map.maxZoom,
        attribution: map.attribution,
      },
    },
    layers: [
      { id: 'background', type: 'background' as const, paint: { 'background-color': background } },
      { id: 'base', type: 'raster' as const, source: 'base' },
    ],
  };
}

/** Where users create the free keys. Shown as text in Settings. */
export const MAP_KEY_INFO: Record<MapKeyId, { label: string; usedFor: string; getIt: string }> = {
  esri: { label: 'Esri (ArcGIS Location Platform)', usedFor: 'Satellite map', getIt: 'Create a free ArcGIS Location Platform account at location.arcgis.com and make an API key with the Basemaps privilege.' },
  os: { label: 'Ordnance Survey', usedFor: 'Ordnance Survey map of Great Britain', getIt: 'Create a free account at osdatahub.os.uk and add the OS Maps API to a project.' },
  nls: { label: 'National Land Survey of Finland', usedFor: 'NLS map of Finland', getIt: 'Ask for a free API key on maanmittauslaitos.fi (open map tile service).' },
  firms: { label: 'NASA FIRMS', usedFor: 'Wildfires layer', getIt: 'Request a free MAP_KEY at firms.modaps.eosdis.nasa.gov (API section).' },
};

// ---------- Sport overlays from OpenStreetMap route relations ----------

export type SportOverlay = 'hiking' | 'cycling' | 'mtb';

const ROUTE_TAG: Record<SportOverlay, string> = { hiking: '^(hiking|foot)$', cycling: '^bicycle$', mtb: '^mtb$' };

export const SPORT_OVERLAY_COLOR: Record<SportOverlay, string> = { hiking: '#C2185B', cycling: '#6A3FC8', mtb: '#3E2723' };

export interface OverlayLine {
  id: string;
  name: string;
  points: LatLng[];
}

/** Overpass query for marked routes of one sport inside a box. Exposed for tests. */
export function buildOverlayQuery(kind: SportOverlay, b: BBox): string {
  const box = `${b.south.toFixed(4)},${b.west.toFixed(4)},${b.north.toFixed(4)},${b.east.toFixed(4)}`;
  return `[out:json][timeout:25];relation["type"="route"]["route"~"${ROUTE_TAG[kind]}"](${box});way(r)(${box});out tags geom 4000;`;
}

/** Biggest box (in degrees, roughly 30 km) that is fetched at once, to stay polite to Overpass. */
export const OVERLAY_MAX_SPAN = 0.3;

/**
 * Marked hiking, cycling or mountain bike routes inside a box, drawn as an overlay.
 * Data from OpenStreetMap through the public Overpass API.
 */
export async function overlayRoutesInBox(ctx: ProviderContext, kind: SportOverlay, b: BBox): Promise<OverlayLine[]> {
  if (b.east - b.west > OVERLAY_MAX_SPAN || b.north - b.south > OVERLAY_MAX_SPAN) return [];
  const res = await getJson<{ elements?: Array<{ type: string; id: number; geometry?: LatLng[]; tags?: Record<string, string> }> }>(
    ctx,
    'OpenStreetMap routes',
    'https://overpass-api.de/api/interpreter',
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(buildOverlayQuery(kind, b))}` },
  );
  return (res.elements ?? [])
    .filter((e) => e.type === 'way' && (e.geometry?.length ?? 0) > 1)
    .map((e) => ({ id: `w${e.id}`, name: e.tags?.name ?? '', points: (e.geometry as LatLng[]).map((p) => ({ lat: p.lat, lon: p.lon })) }));
}

// ---------- Wildfires from NASA FIRMS ----------

export interface FireSpot extends LatLng {
  /** Fire radiative power in megawatts. */
  frp: number;
  confidence: string;
  /** Detection time, ms since epoch (UTC). */
  at: number;
}

export const FIRMS_ATTRIBUTION = 'Fire data: NASA FIRMS (VIIRS)';

/** Parses the FIRMS area CSV. Exposed for tests. */
export function parseFirmsCsv(csv: string): FireSpot[] {
  const lines = csv.trim().split(/\r?\n/);
  const head = (lines.shift() ?? '').split(',');
  const col = (n: string) => head.indexOf(n);
  const [iLat, iLon, iFrp, iConf, iDate, iTime] = [col('latitude'), col('longitude'), col('frp'), col('confidence'), col('acq_date'), col('acq_time')];
  if (iLat < 0 || iLon < 0) {
    // FIRMS answers in plain text when the key is wrong or a limit is reached.
    throw new ProviderError(`NASA FIRMS: ${csv.slice(0, 120).trim() || 'unexpected answer'}. Check the key in Settings.`, undefined, 'NASA FIRMS');
  }
  const out: FireSpot[] = [];
  for (const line of lines) {
    const f = line.split(',');
    const lat = Number(f[iLat]);
    const lon = Number(f[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const t = (f[iTime] ?? '0000').padStart(4, '0');
    const at = Date.parse(`${f[iDate] ?? ''}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
    out.push({ lat, lon, frp: Number(f[iFrp]) || 0, confidence: f[iConf] ?? '', at: Number.isFinite(at) ? at : 0 });
  }
  return out;
}

/** Active fires seen by satellite in the last `days` days inside a box. Needs the user's own free FIRMS key. */
export async function firesInBox(ctx: ProviderContext, key: string, b: BBox, days = 1): Promise<FireSpot[]> {
  if (!key) throw new ProviderError('Add your free NASA FIRMS key in Settings to see wildfires.', undefined, 'NASA FIRMS');
  const box = [b.west, b.south, b.east, b.north].map((v) => v.toFixed(3)).join(',');
  const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(key)}/VIIRS_SNPP_NRT/${box}/${Math.min(Math.max(1, Math.round(days)), 5)}`;
  let res: Awaited<ReturnType<ProviderContext['fetch']>>;
  try {
    res = await ctx.fetch(url, { headers: { 'User-Agent': ctx.userAgent }, ...(ctx.signal ? { signal: ctx.signal } : {}) });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new ProviderError('NASA FIRMS could not be reached. Check your connection.', undefined, 'NASA FIRMS');
  }
  if (!res.ok) throw new ProviderError(`NASA FIRMS returned an error (${res.status}). Check the key in Settings.`, res.status, 'NASA FIRMS');
  return parseFirmsCsv(await res.text());
}
