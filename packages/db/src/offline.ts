import type { BBox, TileId } from '@tracking/core';
import type { SqlDriver } from './driver';
import { newId } from './ids';

export type RegionStatus = 'pending' | 'downloading' | 'paused' | 'complete' | 'incomplete' | 'failed';

export interface OfflineRegion extends BBox {
  id: string;
  name: string;
  minZoom: number;
  maxZoom: number;
  source: 'download' | 'import';
  styleUrl: string | null;
  filePath: string | null;
  routingGraphPath: string | null;
  status: RegionStatus;
  bytes: number;
  verifiedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

const COLUMNS = `id, name, west, south, east, north, min_zoom AS minZoom, max_zoom AS maxZoom, source,
  style_url AS styleUrl, file_path AS filePath, routing_graph_path AS routingGraphPath, status, bytes,
  verified_at AS verifiedAt, created_at AS createdAt, updated_at AS updatedAt`;

export class OfflineRepository {
  constructor(private readonly db: SqlDriver) {}

  async createRegion(
    r: Pick<OfflineRegion, 'name' | 'west' | 'south' | 'east' | 'north' | 'minZoom' | 'maxZoom' | 'source'> &
      Partial<Pick<OfflineRegion, 'styleUrl' | 'filePath'>>,
    now = Date.now(),
  ): Promise<string> {
    const id = newId();
    await this.db.run(
      `INSERT INTO offline_region (id, name, west, south, east, north, min_zoom, max_zoom, source, style_url, file_path, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, r.name, r.west, r.south, r.east, r.north, r.minZoom, r.maxZoom, r.source, r.styleUrl ?? null, r.filePath ?? null, r.source === 'import' ? 'complete' : 'pending', now, now],
    );
    return id;
  }

  async regions(): Promise<OfflineRegion[]> {
    return this.db.all(`SELECT ${COLUMNS} FROM offline_region ORDER BY created_at DESC`);
  }

  async region(id: string): Promise<OfflineRegion | null> {
    return (await this.db.get<OfflineRegion>(`SELECT ${COLUMNS} FROM offline_region WHERE id = ?`, [id])) ?? null;
  }

  async setStatus(id: string, status: RegionStatus, bytes?: number, now = Date.now()) {
    await this.db.run('UPDATE offline_region SET status = ?, bytes = COALESCE(?, bytes), updated_at = ? WHERE id = ?', [status, bytes ?? null, now, id]);
  }

  async setRoutingGraph(id: string, path: string | null, now = Date.now()) {
    await this.db.run('UPDATE offline_region SET routing_graph_path = ?, updated_at = ? WHERE id = ?', [path, now, id]);
  }

  async markVerified(id: string, ok: boolean, now = Date.now()) {
    await this.db.run('UPDATE offline_region SET verified_at = ?, status = ?, updated_at = ? WHERE id = ?', [ok ? now : null, ok ? 'complete' : 'incomplete', now, id]);
  }

  /** Regions whose bounds contain the point, for "is this area available offline". */
  async regionsAt(lat: number, lon: number): Promise<OfflineRegion[]> {
    return this.db.all(
      `SELECT ${COLUMNS} FROM offline_region WHERE status = 'complete' AND ? BETWEEN south AND north AND ? BETWEEN west AND east`,
      [lat, lon],
    );
  }

  // ---- shared tile store (web) ----

  /** Tiles from `tiles` that are not stored yet, so a new region never downloads a tile twice. */
  async missingTiles(source: string, tiles: readonly TileId[]): Promise<TileId[]> {
    const missing: TileId[] = [];
    for (const t of tiles) {
      const row = await this.db.get('SELECT 1 AS x FROM stored_tile WHERE source = ? AND z = ? AND x = ? AND y = ?', [source, t.z, t.x, t.y]);
      if (!row) missing.push(t);
    }
    return missing;
  }

  async recordTile(regionId: string, source: string, t: TileId, bytes: number) {
    await this.db.run(
      'INSERT INTO stored_tile (source, z, x, y, bytes) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET bytes = excluded.bytes',
      [source, t.z, t.x, t.y, bytes],
    );
    await this.db.run('INSERT OR IGNORE INTO region_tile (region_id, source, z, x, y) VALUES (?, ?, ?, ?, ?)', [regionId, source, t.z, t.x, t.y]);
  }

  async regionTileStats(regionId: string): Promise<{ tiles: number; bytes: number }> {
    const row = await this.db.get<{ tiles: number; bytes: number | null }>(
      `SELECT COUNT(*) AS tiles, SUM(s.bytes) AS bytes FROM region_tile r
       JOIN stored_tile s USING (source, z, x, y) WHERE r.region_id = ?`,
      [regionId],
    );
    return { tiles: row?.tiles ?? 0, bytes: row?.bytes ?? 0 };
  }

  /**
   * Deletes a region and returns the tiles no other region uses, so the caller can remove
   * them from storage.
   */
  async deleteRegion(id: string): Promise<Array<TileId & { source: string }>> {
    return this.db.transaction(async () => {
      const orphans = await this.db.all<TileId & { source: string }>(
        `SELECT r.source, r.z, r.x, r.y FROM region_tile r WHERE r.region_id = ?
         AND NOT EXISTS (SELECT 1 FROM region_tile o WHERE o.source = r.source AND o.z = r.z AND o.x = r.x AND o.y = r.y AND o.region_id != r.region_id)`,
        [id],
      );
      await this.db.run('DELETE FROM offline_region WHERE id = ?', [id]);
      for (const t of orphans) await this.db.run('DELETE FROM stored_tile WHERE source = ? AND z = ? AND x = ? AND y = ?', [t.source, t.z, t.x, t.y]);
      return orphans;
    });
  }

  async totalBytes(): Promise<number> {
    const a = await this.db.get<{ n: number | null }>('SELECT SUM(bytes) AS n FROM stored_tile');
    const b = await this.db.get<{ n: number | null }>("SELECT SUM(bytes) AS n FROM offline_region WHERE source = 'import'");
    return (a?.n ?? 0) + (b?.n ?? 0);
  }
}

export class CacheRepository {
  constructor(private readonly db: SqlDriver) {}

  /** Weather is cached per ~1 km grid cell so nearby requests reuse it. */
  static weatherKey(lat: number, lon: number) {
    return `${lat.toFixed(2)},${lon.toFixed(2)}`;
  }

  async putWeather(lat: number, lon: number, payload: unknown, now = Date.now()) {
    await this.db.run(
      'INSERT INTO weather_cache (key, lat, lon, payload, fetched_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at',
      [CacheRepository.weatherKey(lat, lon), lat, lon, JSON.stringify(payload), now],
    );
  }

  async getWeather<T>(lat: number, lon: number): Promise<{ payload: T; fetchedAt: number } | null> {
    const row = await this.db.get<{ payload: string; fetched_at: number }>('SELECT payload, fetched_at FROM weather_cache WHERE key = ?', [CacheRepository.weatherKey(lat, lon)]);
    return row ? { payload: JSON.parse(row.payload) as T, fetchedAt: row.fetched_at } : null;
  }

  async putPlaces(places: Array<{ id: string; kind: string; name?: string; lat: number; lon: number; tags: Record<string, string> }>, now = Date.now()) {
    await this.db.transaction(async () => {
      for (const p of places) {
        await this.db.run(
          `INSERT INTO place_cache (id, kind, name, lat, lon, tags, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, name = excluded.name, lat = excluded.lat, lon = excluded.lon, tags = excluded.tags, fetched_at = excluded.fetched_at`,
          [p.id, p.kind, p.name ?? null, p.lat, p.lon, JSON.stringify(p.tags), now],
        );
      }
    });
  }

  async placesIn(bbox: BBox, kinds?: string[]) {
    const kindSql = kinds?.length ? `AND kind IN (${kinds.map(() => '?').join(', ')})` : '';
    const rows = await this.db.all<{ id: string; kind: string; name: string | null; lat: number; lon: number; tags: string; fetched_at: number }>(
      `SELECT * FROM place_cache WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? ${kindSql} LIMIT 2000`,
      [bbox.south, bbox.north, bbox.west, bbox.east, ...(kinds ?? [])],
    );
    return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, lat: r.lat, lon: r.lon, tags: JSON.parse(r.tags) as Record<string, string>, fetchedAt: r.fetched_at }));
  }
}
