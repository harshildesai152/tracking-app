import {
  NOTE_KINDS,
  decodePolyline,
  encodePolyline,
  type Difficulty,
  type LatLng,
  type Maneuver,
  type NoteKind,
  type Sport,
  type TrackPoint,
} from '@tracking/core';
import type { SqlDriver } from './driver';
import { newId } from './ids';

export type RouteSource = 'planned' | 'imported' | 'recorded';
export type Visibility = 'private' | 'public';

export interface RouteWaypoint extends LatLng {
  name?: string;
  kind?: 'start' | 'via' | 'end';
}

export interface RouteSegment {
  fromIndex: number;
  toIndex: number;
  surface?: string;
  wayType?: string;
  distance: number;
}

export interface SavedRoute {
  id: string;
  name: string;
  description: string;
  sport: Sport;
  source: RouteSource;
  coordinates: TrackPoint[];
  maneuvers: Maneuver[];
  waypoints: RouteWaypoint[];
  segments: RouteSegment[];
  distance: number;
  duration: number;
  gain: number;
  loss: number;
  maxEle: number | null;
  minEle: number | null;
  difficulty: Difficulty | null;
  routingOptions: Record<string, unknown> | null;
  visibility: Visibility;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** A note the user put along a saved route, such as water or a campsite. */
export interface RouteNote extends LatLng {
  id: string;
  routeId: string;
  kind: NoteKind;
  text: string;
  createdAt: number;
  updatedAt: number;
}

interface NoteRow { id: string; route_id: string; lat: number; lon: number; kind: string; text: string; created_at: number; updated_at: number }
const noteKind = (k: string): NoteKind => ((NOTE_KINDS as string[]).includes(k) ? (k as NoteKind) : 'other');
const noteFromRow = (r: NoteRow): RouteNote => ({ id: r.id, routeId: r.route_id, lat: r.lat, lon: r.lon, kind: noteKind(r.kind), text: r.text, createdAt: r.created_at, updatedAt: r.updated_at });

export type RouteSummary = Omit<SavedRoute, 'coordinates' | 'maneuvers' | 'waypoints' | 'segments'> & {
  /** Encoded polyline (precision 6) for drawing a thumbnail without loading the route. */
  geometry: string;
};

export type NewRoute = Omit<SavedRoute, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'visibility'> &
  Partial<Pick<SavedRoute, 'id' | 'visibility' | 'completedAt'>>;

interface RouteRow {
  id: string;
  name: string;
  description: string;
  sport: string;
  source: string;
  geometry: string;
  elevations: string | null;
  maneuvers: string | null;
  distance_m: number;
  duration_ms: number;
  gain_m: number;
  loss_m: number;
  max_ele: number | null;
  min_ele: number | null;
  difficulty: string | null;
  routing_options: string | null;
  visibility: string;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

const SUMMARY_COLUMNS =
  'id, name, description, sport, source, geometry, distance_m, duration_ms, gain_m, loss_m, max_ele, min_ele, difficulty, routing_options, visibility, completed_at, created_at, updated_at';

function toSummary(r: RouteRow): RouteSummary {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    sport: r.sport as Sport,
    source: r.source as RouteSource,
    geometry: r.geometry,
    distance: r.distance_m,
    duration: r.duration_ms,
    gain: r.gain_m,
    loss: r.loss_m,
    maxEle: r.max_ele,
    minEle: r.min_ele,
    difficulty: (r.difficulty as Difficulty) ?? null,
    routingOptions: r.routing_options ? JSON.parse(r.routing_options) : null,
    visibility: r.visibility as Visibility,
    completedAt: r.completed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function encodeElevations(coords: readonly TrackPoint[]): string | null {
  return coords.some((c) => c.ele !== undefined)
    ? JSON.stringify(coords.map((c) => (c.ele === undefined ? null : Math.round(c.ele * 10) / 10)))
    : null;
}

export class RouteRepository {
  constructor(private readonly db: SqlDriver) {}

  async create(route: NewRoute, now = Date.now()): Promise<string> {
    const id = route.id ?? newId();
    await this.db.transaction(async () => {
      await this.db.run(
        `INSERT INTO saved_route (id, name, description, sport, source, geometry, elevations, maneuvers,
          distance_m, duration_ms, gain_m, loss_m, max_ele, min_ele, difficulty, routing_options,
          visibility, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          route.name,
          route.description,
          route.sport,
          route.source,
          encodePolyline(route.coordinates, 6),
          encodeElevations(route.coordinates),
          JSON.stringify(route.maneuvers),
          route.distance,
          route.duration,
          route.gain,
          route.loss,
          route.maxEle,
          route.minEle,
          route.difficulty,
          route.routingOptions ? JSON.stringify(route.routingOptions) : null,
          route.visibility ?? 'private',
          route.completedAt ?? null,
          now,
          now,
        ],
      );
      await this.writeChildren(id, route.waypoints, route.segments);
    });
    return id;
  }

  private async writeChildren(id: string, waypoints: RouteWaypoint[], segments: RouteSegment[]) {
    await this.db.run('DELETE FROM route_waypoint WHERE route_id = ?', [id]);
    await this.db.run('DELETE FROM route_segment WHERE route_id = ?', [id]);
    for (const [i, w] of waypoints.entries()) {
      await this.db.run(
        'INSERT INTO route_waypoint (route_id, position, lat, lon, name, kind) VALUES (?, ?, ?, ?, ?, ?)',
        [id, i, w.lat, w.lon, w.name ?? null, w.kind ?? 'via'],
      );
    }
    for (const [i, s] of segments.entries()) {
      await this.db.run(
        'INSERT INTO route_segment (route_id, position, from_index, to_index, surface, way_type, distance_m) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, i, s.fromIndex, s.toIndex, s.surface ?? null, s.wayType ?? null, s.distance],
      );
    }
  }

  /** Replaces a route's content in place, keeping its id, creation time and links from activities. */
  async update(id: string, route: NewRoute, now = Date.now()): Promise<void> {
    const existing = await this.db.get<{ id: string }>('SELECT id FROM saved_route WHERE id = ?', [id]);
    if (!existing) throw new Error(`Route ${id} not found`);
    await this.db.transaction(async () => {
      await this.db.run(
        `UPDATE saved_route SET name = ?, description = ?, sport = ?, source = ?, geometry = ?, elevations = ?, maneuvers = ?,
          distance_m = ?, duration_ms = ?, gain_m = ?, loss_m = ?, max_ele = ?, min_ele = ?, difficulty = ?, routing_options = ?,
          updated_at = ? WHERE id = ?`,
        [
          route.name,
          route.description,
          route.sport,
          route.source,
          encodePolyline(route.coordinates, 6),
          encodeElevations(route.coordinates),
          JSON.stringify(route.maneuvers),
          route.distance,
          route.duration,
          route.gain,
          route.loss,
          route.maxEle,
          route.minEle,
          route.difficulty,
          route.routingOptions ? JSON.stringify(route.routingOptions) : null,
          now,
          id,
        ],
      );
      await this.writeChildren(id, route.waypoints, route.segments);
    });
  }

  async rename(id: string, name: string, description?: string, now = Date.now()) {
    await this.db.run(
      'UPDATE saved_route SET name = ?, description = COALESCE(?, description), updated_at = ? WHERE id = ?',
      [name, description ?? null, now, id],
    );
  }

  async setVisibility(id: string, visibility: Visibility, now = Date.now()) {
    await this.db.run('UPDATE saved_route SET visibility = ?, updated_at = ? WHERE id = ?', [visibility, now, id]);
  }

  async markCompleted(id: string, at = Date.now()) {
    await this.db.run('UPDATE saved_route SET completed_at = ?, updated_at = ? WHERE id = ?', [at, at, id]);
  }

  async duplicate(id: string, now = Date.now()): Promise<string> {
    const route = await this.get(id);
    if (!route) throw new Error(`Route ${id} not found`);
    const { id: _id, createdAt: _c, updatedAt: _u, completedAt: _d, ...rest } = route;
    const nid = await this.create({ ...rest, name: `${route.name} (copy)` }, now);
    for (const n of await this.notes(id)) await this.addNote({ routeId: nid, lat: n.lat, lon: n.lon, kind: n.kind, text: n.text }, now);
    return nid;
  }

  /** Trail notes of one route, oldest first. */
  async notes(routeId: string): Promise<RouteNote[]> {
    const rows = await this.db.all<NoteRow>('SELECT * FROM route_note WHERE route_id = ? ORDER BY created_at', [routeId]);
    return rows.map(noteFromRow);
  }

  /** Number of trail notes per route, for lists. */
  async noteCounts(): Promise<Record<string, number>> {
    const rows = await this.db.all<{ route_id: string; n: number }>('SELECT route_id, COUNT(*) AS n FROM route_note GROUP BY route_id');
    return Object.fromEntries(rows.map((r) => [r.route_id, r.n]));
  }

  async addNote(input: { routeId: string; lat: number; lon: number; kind: NoteKind; text?: string }, now = Date.now()): Promise<string> {
    const id = newId();
    await this.db.run('INSERT INTO route_note (id, route_id, lat, lon, kind, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      id,
      input.routeId,
      input.lat,
      input.lon,
      noteKind(input.kind),
      (input.text ?? '').trim(),
      now,
      now,
    ]);
    return id;
  }

  async updateNote(id: string, patch: { kind?: NoteKind; text?: string; lat?: number; lon?: number }, now = Date.now()) {
    const sets: string[] = [];
    const params: (string | number)[] = [];
    if (patch.kind !== undefined) (sets.push('kind = ?'), params.push(noteKind(patch.kind)));
    if (patch.text !== undefined) (sets.push('text = ?'), params.push(patch.text.trim()));
    if (patch.lat !== undefined && patch.lon !== undefined) (sets.push('lat = ?', 'lon = ?'), params.push(patch.lat, patch.lon));
    if (!sets.length) return;
    sets.push('updated_at = ?');
    params.push(now, id);
    await this.db.run(`UPDATE route_note SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  async deleteNote(id: string) {
    await this.db.run('DELETE FROM route_note WHERE id = ?', [id]);
  }

  async delete(id: string) {
    await this.db.run('DELETE FROM saved_route WHERE id = ?', [id]);
  }

  async list(options: { sport?: Sport; limit?: number; offset?: number; search?: string } = {}): Promise<RouteSummary[]> {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (options.sport) {
      where.push('sport = ?');
      params.push(options.sport);
    }
    if (options.search) {
      where.push("name LIKE ? ESCAPE '\\'");
      params.push(`%${options.search.replace(/[%_]/g, (m) => `\\${m}`)}%`);
    }
    const sql = `SELECT ${SUMMARY_COLUMNS} FROM saved_route ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY updated_at DESC LIMIT ? OFFSET ?`;
    params.push(options.limit ?? 50, options.offset ?? 0);
    const rows = await this.db.all<RouteRow>(sql, params);
    return rows.map(toSummary);
  }

  async get(id: string): Promise<SavedRoute | null> {
    const r = await this.db.get<RouteRow>('SELECT * FROM saved_route WHERE id = ?', [id]);
    if (!r) return null;
    const coords = decodePolyline(r.geometry, 6) as TrackPoint[];
    if (r.elevations) {
      const eles = JSON.parse(r.elevations) as (number | null)[];
      coords.forEach((c, i) => {
        const e = eles[i];
        if (e !== null && e !== undefined) c.ele = e;
      });
    }
    const waypoints = await this.db.all<{ lat: number; lon: number; name: string | null; kind: string }>(
      'SELECT lat, lon, name, kind FROM route_waypoint WHERE route_id = ? ORDER BY position',
      [id],
    );
    const segments = await this.db.all<{ from_index: number; to_index: number; surface: string | null; way_type: string | null; distance_m: number }>(
      'SELECT from_index, to_index, surface, way_type, distance_m FROM route_segment WHERE route_id = ? ORDER BY position',
      [id],
    );
    const { geometry: _g, ...summary } = toSummary(r);
    return {
      ...summary,
      coordinates: coords,
      maneuvers: r.maneuvers ? JSON.parse(r.maneuvers) : [],
      waypoints: waypoints.map((w) => ({
        lat: w.lat,
        lon: w.lon,
        kind: w.kind as RouteWaypoint['kind'],
        ...(w.name ? { name: w.name } : {}),
      })),
      segments: segments.map((s) => ({
        fromIndex: s.from_index,
        toIndex: s.to_index,
        distance: s.distance_m,
        ...(s.surface ? { surface: s.surface } : {}),
        ...(s.way_type ? { wayType: s.way_type } : {}),
      })),
    };
  }
}
