import type { SqlDriver, SqlValue } from './driver';
import { SCHEMA_VERSION } from './migrations';

/** Tables in an order that satisfies foreign keys on import. Caches are left out. */
export const BACKUP_TABLES = [
  'user_profile',
  'app_settings',
  'gear',
  'saved_route',
  'route_waypoint',
  'route_segment',
  'route_note',
  'activity',
  'gps_point',
  'activity_stop',
  'activity_photo',
  'group_track',
  'collection',
  'saved_place',
  'collection_item',
] as const;

export interface Backup {
  format: 'tracking-app-backup';
  schemaVersion: number;
  exportedAt: number;
  tables: Record<string, Record<string, SqlValue>[]>;
}

/** Exports the user's own data as plain JSON. Downloaded map tiles and caches are not included. */
export async function exportBackup(db: SqlDriver, now = Date.now()): Promise<Backup> {
  const tables: Backup['tables'] = {};
  for (const t of BACKUP_TABLES) {
    tables[t] = await db.all<Record<string, SqlValue>>(`SELECT * FROM ${t}`);
  }
  return { format: 'tracking-app-backup', schemaVersion: SCHEMA_VERSION, exportedAt: now, tables };
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

/**
 * Replaces all user data with the backup's contents, in one transaction.
 * Rejects files from a newer app version and column names that are not plain identifiers.
 */
export async function importBackup(db: SqlDriver, backup: unknown): Promise<{ rows: number }> {
  const b = backup as Partial<Backup> | null;
  if (!b || b.format !== 'tracking-app-backup' || typeof b.tables !== 'object' || b.tables === null) {
    throw new Error('This file is not a Tracking App backup.');
  }
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of the app. Update the app first.');
  }
  let rows = 0;
  await db.transaction(async () => {
    for (const t of [...BACKUP_TABLES].reverse()) await db.run(`DELETE FROM ${t}`);
    for (const t of BACKUP_TABLES) {
      const list = (b.tables as Record<string, unknown>)[t];
      if (!Array.isArray(list)) continue;
      for (const row of list as Record<string, SqlValue>[]) {
        const cols = Object.keys(row);
        if (!cols.length || !cols.every((c) => IDENT.test(c))) throw new Error(`Bad column in ${t}.`);
        await db.run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => row[c] ?? null));
        rows++;
      }
    }
  });
  return { rows };
}
