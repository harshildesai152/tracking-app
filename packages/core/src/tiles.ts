import type { BBox } from './types';

export interface TileId {
  z: number;
  x: number;
  y: number;
}

const MAX_LAT = 85.0511287798066;

export function lonToTileX(lon: number, z: number): number {
  const n = 2 ** z;
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
}

export function latToTileY(lat: number, z: number): number {
  const n = 2 ** z;
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return Math.min(n - 1, Math.max(0, y));
}

/** Tile ranges covering a bounding box at one zoom level. */
export function tileRange(bbox: BBox, z: number) {
  return {
    minX: lonToTileX(bbox.west, z),
    maxX: lonToTileX(bbox.east, z),
    minY: latToTileY(bbox.north, z),
    maxY: latToTileY(bbox.south, z),
  };
}

/** Number of tiles needed for a region across a zoom range (inclusive). */
export function countTiles(bbox: BBox, minZoom: number, maxZoom: number): number {
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    const r = tileRange(bbox, z);
    total += (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1);
  }
  return total;
}

export function* tilesInRegion(bbox: BBox, minZoom: number, maxZoom: number): Generator<TileId> {
  for (let z = minZoom; z <= maxZoom; z++) {
    const r = tileRange(bbox, z);
    for (let x = r.minX; x <= r.maxX; x++) for (let y = r.minY; y <= r.maxY; y++) yield { z, x, y };
  }
}

export const tileKey = (t: TileId) => `${t.z}/${t.x}/${t.y}`;

/** Bounding box of a tile in degrees. */
export function tileBounds(t: TileId): BBox {
  const n = 2 ** t.z;
  const lon = (x: number) => (x / n) * 360 - 180;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { west: lon(t.x), east: lon(t.x + 1), north: lat(t.y), south: lat(t.y + 1) };
}

/**
 * Splits a region into parts that each stay within `maxTiles`, by halving the box along
 * its longer side. Used to respect per-download limits of tile providers; each part is
 * started by the user as its own download.
 */
export function splitRegion(bbox: BBox, minZoom: number, maxZoom: number, maxTiles: number): BBox[] {
  if (countTiles(bbox, minZoom, maxZoom) <= maxTiles) return [bbox];
  const width = bbox.east - bbox.west;
  const height = bbox.north - bbox.south;
  // Stop splitting once a single tile at max zoom would already exceed the limit.
  if (width < 1e-6 && height < 1e-6) return [bbox];
  if (width >= height) {
    const mid = bbox.west + width / 2;
    return [
      ...splitRegion({ ...bbox, east: mid }, minZoom, maxZoom, maxTiles),
      ...splitRegion({ ...bbox, west: mid }, minZoom, maxZoom, maxTiles),
    ];
  }
  const mid = bbox.south + height / 2;
  return [
    ...splitRegion({ ...bbox, north: mid }, minZoom, maxZoom, maxTiles),
    ...splitRegion({ ...bbox, south: mid }, minZoom, maxZoom, maxTiles),
  ];
}
