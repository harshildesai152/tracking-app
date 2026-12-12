import type { SqlDriver } from './driver';
import { newId } from './ids';

export type GearKind = 'bike' | 'e-bike' | 'shoes' | 'boots' | 'other';

export interface Gear {
  id: string;
  name: string;
  kind: GearKind;
  notes: string;
  isPrimary: boolean;
  /** Distance already on the item before it was added to the app. */
  startDistance: number;
  /** Optional service interval, e.g. a chain check every 1,500 km. */
  serviceEvery: number | null;
  /** Total distance at which the last service was done. */
  serviceAt: number | null;
  retired: boolean;
  createdAt: number;
  /** Start distance plus every finished activity recorded with this item. */
  totalDistance: number;
  activityCount: number;
}

interface GearRow {
  id: string;
  name: string;
  kind: string;
  notes: string;
  is_primary: number;
  start_distance_m: number;
  service_every_m: number | null;
  service_at_m: number | null;
  retired: number;
  created_at: number;
  logged: number | null;
  n: number;
}

const fromRow = (r: GearRow): Gear => ({
  id: r.id,
  name: r.name,
  kind: r.kind as GearKind,
  notes: r.notes,
  isPrimary: r.is_primary === 1,
  startDistance: r.start_distance_m,
  serviceEvery: r.service_every_m,
  serviceAt: r.service_at_m,
  retired: r.retired === 1,
  createdAt: r.created_at,
  totalDistance: r.start_distance_m + (r.logged ?? 0),
  activityCount: r.n,
});

const SELECT = `SELECT g.*,
  (SELECT SUM(a.distance_m) FROM activity a WHERE a.gear_id = g.id AND a.status = 'finished') AS logged,
  (SELECT COUNT(*) FROM activity a WHERE a.gear_id = g.id AND a.status = 'finished') AS n
  FROM gear g`;

/** Distance left until the next service, or null when no interval is set. */
export function distanceToService(g: Pick<Gear, 'serviceEvery' | 'serviceAt' | 'startDistance' | 'totalDistance'>): number | null {
  if (!g.serviceEvery) return null;
  const last = g.serviceAt ?? g.startDistance;
  return last + g.serviceEvery - g.totalDistance;
}

export class GearRepository {
  constructor(private readonly db: SqlDriver) {}

  async create(
    input: { name: string; kind: GearKind; notes?: string; startDistance?: number; serviceEvery?: number | null; isPrimary?: boolean },
    now = Date.now(),
  ): Promise<string> {
    const id = newId();
    await this.db.transaction(async () => {
      if (input.isPrimary) await this.db.run('UPDATE gear SET is_primary = 0 WHERE kind = ?', [input.kind]);
      await this.db.run(
        'INSERT INTO gear (id, name, kind, notes, is_primary, start_distance_m, service_every_m, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, input.name, input.kind, input.notes ?? '', input.isPrimary ? 1 : 0, input.startDistance ?? 0, input.serviceEvery ?? null, now],
      );
    });
    return id;
  }

  async list(includeRetired = false): Promise<Gear[]> {
    const rows = await this.db.all<GearRow>(`${SELECT} ${includeRetired ? '' : 'WHERE g.retired = 0'} ORDER BY g.is_primary DESC, g.created_at DESC`);
    return rows.map(fromRow);
  }

  async get(id: string): Promise<Gear | null> {
    const r = await this.db.get<GearRow>(`${SELECT} WHERE g.id = ?`, [id]);
    return r ? fromRow(r) : null;
  }

  async setPrimary(id: string) {
    const g = await this.get(id);
    if (!g) return;
    await this.db.transaction(async () => {
      await this.db.run('UPDATE gear SET is_primary = 0 WHERE kind = ?', [g.kind]);
      await this.db.run('UPDATE gear SET is_primary = 1 WHERE id = ?', [id]);
    });
  }

  /** Records a service at the item's current total distance. */
  async markServiced(id: string) {
    const g = await this.get(id);
    if (!g) return;
    await this.db.run('UPDATE gear SET service_at_m = ? WHERE id = ?', [g.totalDistance, id]);
  }

  async setRetired(id: string, retired: boolean) {
    await this.db.run('UPDATE gear SET retired = ?, is_primary = CASE WHEN ? THEN 0 ELSE is_primary END WHERE id = ?', [retired ? 1 : 0, retired ? 1 : 0, id]);
  }

  async delete(id: string) {
    await this.db.run('DELETE FROM gear WHERE id = ?', [id]);
  }
}
