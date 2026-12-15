import { cleanSegments, computeTrackStats, decodePolyline, detectStops, encodePolyline, fixFilterFor, lineLength, movingThresholdFor, sameStop, STATS_VERSION, type ElevationSource, type LatLng, type Sport, type TrackPoint } from '@tracking/core';
import type { SqlDriver, SqlValue } from './driver';
import { newId } from './ids';
import type { Visibility } from './routes';

export type ActivityStatus = 'recording' | 'paused' | 'finished';

export interface Activity {
  id: string;
  name: string;
  sport: Sport;
  status: ActivityStatus;
  routeId: string | null;
  startedAt: number;
  endedAt: number | null;
  elapsed: number;
  distance: number;
  movingTime: number;
  averageSpeed: number;
  maxSpeed: number;
  gain: number;
  loss: number;
  maxEle: number | null;
  minEle: number | null;
  notes: string;
  visibility: Visibility;
  gearId: string | null;
  /** Place names at the start and end, for the timeline. Null until looked up. */
  startPlace: string | null;
  endPlace: string | null;
  /** Colour picked for the recorded line, as #RRGGBB. Null for activities from before the choice existed. */
  lineColor: string | null;
  /** Where the elevations came from. 'map' means they were corrected from an elevation model. */
  elevationSource: ElevationSource;
  /** Version of the stats maths the saved numbers were computed with. */
  statsVersion: number;
  /** Length of the line matched to roads, when the recording was matched. */
  matchedDistance: number | null;
  /** Whether the map shows the line matched to roads instead of the raw GPS line. */
  showMatched: boolean;
  /** Steps counted by the phone's step sensor while recording; null when they were not counted. */
  steps: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ActivityPhoto {
  id: string;
  activityId: string;
  path: string;
  lat: number | null;
  lon: number | null;
  takenAt: number | null;
  caption: string;
  /** The stop this photo belongs to, if any. */
  stopId: string | null;
}

/** A stop along a recording: added with the Add stop button, or found where the track stood still. */
export interface ActivityStop {
  id: string;
  activityId: string;
  lat: number;
  lon: number;
  arrivedAt: number;
  /** When the track moved on. Null for a stop added by hand until the stay is measured when the recording finishes. */
  leftAt: number | null;
  name: string;
  note: string;
  /** True when the app found it, false when added by hand. */
  auto: boolean;
  /** Place name looked up once, or empty when nothing was found. Null until looked up. */
  place: string | null;
  createdAt: number;
}

interface PhotoRow { id: string; activity_id: string; path: string; lat: number | null; lon: number | null; taken_at: number | null; caption: string; stop_id?: string | null }
const photoFromRow = (r: PhotoRow): ActivityPhoto => ({ id: r.id, activityId: r.activity_id, path: r.path, lat: r.lat, lon: r.lon, takenAt: r.taken_at, caption: r.caption, stopId: r.stop_id ?? null });

interface StopRow { id: string; activity_id: string; lat: number; lon: number; arrived_at: number; left_at: number | null; name: string; note: string; auto: number; place: string | null; created_at: number }
const stopFromRow = (r: StopRow): ActivityStop => ({
  id: r.id, activityId: r.activity_id, lat: r.lat, lon: r.lon, arrivedAt: r.arrived_at, leftAt: r.left_at, name: r.name, note: r.note, auto: r.auto === 1, place: r.place, createdAt: r.created_at,
});

interface ActivityRow {
  id: string;
  name: string;
  sport: string;
  status: string;
  route_id: string | null;
  started_at: number;
  ended_at: number | null;
  elapsed_ms: number;
  distance_m: number;
  moving_ms: number;
  avg_speed: number;
  max_speed: number;
  gain_m: number;
  loss_m: number;
  max_ele: number | null;
  min_ele: number | null;
  notes: string;
  visibility: string;
  gear_id: string | null;
  start_place?: string | null;
  end_place?: string | null;
  line_color?: string | null;
  elevation_source?: string | null;
  stats_version?: number | null;
  matched_distance?: number | null;
  show_matched?: number | null;
  steps?: number | null;
  created_at: number;
  updated_at: number;
}

const fromRow = (r: ActivityRow): Activity => ({
  id: r.id,
  name: r.name,
  sport: r.sport as Sport,
  status: r.status as ActivityStatus,
  routeId: r.route_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  elapsed: r.elapsed_ms,
  distance: r.distance_m,
  movingTime: r.moving_ms,
  averageSpeed: r.avg_speed,
  maxSpeed: r.max_speed,
  gain: r.gain_m,
  loss: r.loss_m,
  maxEle: r.max_ele,
  minEle: r.min_ele,
  notes: r.notes,
  visibility: r.visibility as Visibility,
  gearId: r.gear_id ?? null,
  startPlace: r.start_place ?? null,
  endPlace: r.end_place ?? null,
  lineColor: r.line_color ?? null,
  // Before the source was saved, every activity came from the phone's GPS or a file;
  // finish() and refreshStats() fill it in, see guessSource.
  elevationSource: (r.elevation_source as ElevationSource | null) ?? 'gps',
  statsVersion: r.stats_version ?? 0,
  matchedDistance: r.matched_distance ?? null,
  showMatched: !!r.show_matched && r.matched_distance != null,
  steps: r.steps ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class ActivityRepository {
  constructor(private readonly db: SqlDriver) {}

  /** Creates an activity row as soon as recording starts, so points can be saved live. */
  async start(input: { sport: Sport; name?: string; routeId?: string | null; startedAt?: number; lineColor?: string | null; elevationSource?: ElevationSource }): Promise<string> {
    const id = newId();
    const t = input.startedAt ?? Date.now();
    await this.db.run(
      `INSERT INTO activity (id, name, sport, status, route_id, started_at, line_color, elevation_source, height_datum, created_at, updated_at)
       VALUES (?, ?, ?, 'recording', ?, ?, ?, ?, 'msl', ?, ?)`,
      [id, input.name ?? defaultName(input.sport, t), input.sport, input.routeId ?? null, t, input.lineColor ?? null, input.elevationSource ?? 'gps', t, t],
    );
    return id;
  }

  /** Appends GPS points in one transaction. Points are numbered in arrival order. */
  async appendPoints(activityId: string, segment: number, points: readonly TrackPoint[]): Promise<void> {
    if (!points.length) return;
    await this.db.transaction(async () => {
      const row = await this.db.get<{ n: number | null }>('SELECT MAX(seq) AS n FROM gps_point WHERE activity_id = ?', [activityId]);
      let seq = (row?.n ?? -1) + 1;
      for (const p of points) {
        const values: SqlValue[] = [
          activityId,
          seq++,
          segment,
          p.lat,
          p.lon,
          p.ele ?? null,
          p.time ?? null,
          p.accuracy ?? null,
          p.speed ?? null,
          p.heading ?? null,
        ];
        await this.db.run(
          'INSERT INTO gps_point (activity_id, seq, segment, lat, lon, ele, time, accuracy, speed, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          values,
        );
      }
    });
  }

  /** Saves the steps counted so far by the phone's step sensor. */
  async setSteps(id: string, steps: number | null, now = Date.now()) {
    await this.db.run('UPDATE activity SET steps = ?, updated_at = ? WHERE id = ?', [steps == null ? null : Math.max(0, Math.round(steps)), now, id]);
  }

  async setStatus(id: string, status: ActivityStatus, elapsed: number, now = Date.now()) {
    await this.db.run('UPDATE activity SET status = ?, elapsed_ms = ?, updated_at = ? WHERE id = ?', [status, elapsed, now, id]);
  }

  /**
   * The recorded line, split at pauses. Corrected activities return the elevation-model heights.
   * Phone recordings are cleaned (see cleanSegment in @tracking/core): every usable fix is stored,
   * and the line, stats and replay all use the same cleaned points. Pass raw for the stored fixes,
   * one per row, as needed when saving something per stored point.
   */
  async segments(activityId: string, options: { raw?: boolean } = {}): Promise<TrackPoint[][]> {
    const src = await this.db.get<{ elevation_source: string | null; sport: string }>('SELECT elevation_source, sport FROM activity WHERE id = ?', [activityId]);
    const useMap = src?.elevation_source === 'map';
    const rows = await this.db.all<{
      segment: number;
      lat: number;
      lon: number;
      ele: number | null;
      map_ele: number | null;
      time: number | null;
      accuracy: number | null;
      speed: number | null;
      heading: number | null;
    }>('SELECT segment, lat, lon, ele, map_ele, time, accuracy, speed, heading FROM gps_point WHERE activity_id = ? ORDER BY seq', [activityId]);
    const out: TrackPoint[][] = [];
    let current = Number.NaN;
    for (const r of rows) {
      if (r.segment !== current) {
        out.push([]);
        current = r.segment;
      }
      const p: TrackPoint = { lat: r.lat, lon: r.lon };
      const ele = useMap && r.map_ele !== null ? r.map_ele : r.ele;
      if (ele !== null) p.ele = ele;
      if (r.time !== null) p.time = r.time;
      if (r.accuracy !== null) p.accuracy = r.accuracy;
      if (r.speed !== null) p.speed = r.speed;
      if (r.heading !== null) p.heading = r.heading;
      (out[out.length - 1] as TrackPoint[]).push(p);
    }
    // Imported files have no accuracy per point and are used as they are.
    const fromPhone = rows.some((r) => r.accuracy !== null);
    if (options.raw || !fromPhone || !src) return out;
    return cleanSegments(out, fixFilterFor(src.sport as Sport));
  }

  /**
   * Turns phone altitudes of older activities into heights above sea level, once.
   * Android reports heights above the WGS84 ellipsoid; `convert` maps one to sea level,
   * or is null where the phone already gave sea-level heights (iOS). Returns how many were changed.
   */
  async fixHeightDatum(convert: ((lat: number, lon: number, ele: number) => number) | null): Promise<number> {
    const rows = await this.db.all<{ id: string }>('SELECT id FROM activity WHERE height_datum IS NULL');
    if (!rows.length) return 0;
    let changed = 0;
    for (const { id } of rows) {
      await this.db.transaction(async () => {
        if (convert) {
          const pts = await this.db.all<{ seq: number; lat: number; lon: number; ele: number }>(
            'SELECT seq, lat, lon, ele FROM gps_point WHERE activity_id = ? AND ele IS NOT NULL AND accuracy IS NOT NULL',
            [id],
          );
          for (const p of pts) await this.db.run('UPDATE gps_point SET ele = ? WHERE activity_id = ? AND seq = ?', [convert(p.lat, p.lon, p.ele), id, p.seq]);
          if (pts.length) changed++;
        }
        // stats_version 0 makes the numbers be worked out again the next time it is opened.
        await this.db.run("UPDATE activity SET height_datum = 'msl', stats_version = 0 WHERE id = ?", [id]);
      });
    }
    return changed;
  }

  /** Computes final statistics from the stored points and marks the activity finished. */
  async finish(id: string, elapsed: number, now = Date.now()): Promise<Activity> {
    const source = await this.sourceOf(id);
    const segs = await this.segments(id);
    const row = await this.db.get<{ sport: string }>('SELECT sport FROM activity WHERE id = ?', [id]);
    const s = computeTrackStats(segs, { elevationSource: source, movingSpeedThreshold: movingThresholdFor((row?.sport ?? 'walking') as Sport) });
    elapsed = await this.trimmedElapsed(id, elapsed);
    await this.db.run(
      `UPDATE activity SET status = 'finished', ended_at = ?, elapsed_ms = ?, distance_m = ?, moving_ms = ?,
        avg_speed = ?, max_speed = ?, gain_m = ?, loss_m = ?, max_ele = ?, min_ele = ?, elevation_source = ?, stats_version = ?, updated_at = ? WHERE id = ?`,
      [s.endTime ?? now, elapsed, s.distance, s.movingTime, s.averageSpeed, s.maxSpeed, s.elevationGain, s.elevationLoss, s.maxElevation, s.minElevation, source, STATS_VERSION, now, id],
    );
    await this.scanStops(id);
    const a = await this.get(id);
    if (!a) throw new Error(`Activity ${id} not found`);
    return a;
  }

  /**
   * Timer time without the wait for the first GPS fix and the time after the last one.
   * The timer starts when Start is pressed, but the phone can take minutes to find itself,
   * which made elapsed time minutes longer than the ride. Only the phone's own recordings
   * are trimmed; with pauses the timer is already shorter than the span and is kept.
   */
  private async trimmedElapsed(id: string, elapsed: number): Promise<number> {
    const r = await this.db.get<{ a: number | null; b: number | null }>(
      'SELECT MIN(time) AS a, MAX(time) AS b FROM gps_point WHERE activity_id = ? AND accuracy IS NOT NULL',
      [id],
    );
    const span = r?.a != null && r?.b != null ? r.b - r.a : 0;
    return span > 0 && elapsed > span ? span : elapsed;
  }

  /**
   * Where an activity's elevations came from. Activities saved before this was recorded are
   * judged by their points: the phone stores an accuracy with every fix, imported files do not.
   */
  private async sourceOf(id: string): Promise<ElevationSource> {
    const r = await this.db.get<{ elevation_source: string | null }>('SELECT elevation_source FROM activity WHERE id = ?', [id]);
    if (r?.elevation_source) return r.elevation_source as ElevationSource;
    const p = await this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM gps_point WHERE activity_id = ? AND accuracy IS NOT NULL', [id]);
    return (p?.n ?? 0) > 0 ? 'gps' : 'file';
  }

  /**
   * Recomputes a finished activity's numbers from its stored points with the current maths.
   * Elapsed (timer) time is kept, because pauses are not stored as points, except that the
   * wait for the first GPS fix and the time after the last one are taken off.
   */
  async refreshStats(id: string, now = Date.now()): Promise<Activity | null> {
    const a = await this.get(id);
    if (!a || a.status !== 'finished') return a;
    const source = await this.sourceOf(id);
    const s = computeTrackStats(await this.segments(id), { elevationSource: source, movingSpeedThreshold: movingThresholdFor(a.sport) });
    const elapsed = await this.trimmedElapsed(id, a.elapsed);
    // Moving time can never be more than the timer time.
    const moving = elapsed > 0 ? Math.min(s.movingTime, elapsed) : s.movingTime;
    await this.db.run(
      `UPDATE activity SET elapsed_ms = ?, distance_m = ?, moving_ms = ?, avg_speed = ?, max_speed = ?, gain_m = ?, loss_m = ?, max_ele = ?, min_ele = ?,
        elevation_source = ?, stats_version = ?, updated_at = ? WHERE id = ?`,
      [elapsed, s.distance, moving, moving > 0 ? s.distance / (moving / 1000) : 0, s.maxSpeed, s.elevationGain, s.elevationLoss, s.maxElevation, s.minElevation, source, STATS_VERSION, now, id],
    );
    return this.get(id);
  }

  /** Recomputes every finished activity saved with older maths, oldest maths first. Returns how many. */
  async refreshOutdatedStats(): Promise<number> {
    const rows = await this.db.all<{ id: string }>("SELECT id FROM activity WHERE status = 'finished' AND stats_version < ? ORDER BY started_at DESC", [STATS_VERSION]);
    for (const r of rows) await this.refreshStats(r.id);
    return rows.length;
  }

  /**
   * Saves elevations looked up from an elevation model, one per stored point in order,
   * switches the activity to them and recomputes its numbers. The phone's own altitudes are kept.
   */
  async setMapElevations(id: string, elevations: readonly (number | null)[], now = Date.now()): Promise<Activity | null> {
    const rows = await this.db.all<{ seq: number }>('SELECT seq FROM gps_point WHERE activity_id = ? ORDER BY seq', [id]);
    if (rows.length !== elevations.length) throw new Error('The elevations do not match the recorded points.');
    await this.db.transaction(async () => {
      for (const [i, r] of rows.entries()) {
        const e = elevations[i];
        await this.db.run('UPDATE gps_point SET map_ele = ? WHERE activity_id = ? AND seq = ?', [e != null && Number.isFinite(e) ? e : null, id, r.seq]);
      }
      await this.db.run("UPDATE activity SET elevation_source = 'map' WHERE id = ?", [id]);
    });
    return this.refreshStats(id, now);
  }

  /** Saves the line matched to roads, one point list per recorded segment, and shows it. Null removes it. */
  async setMatchedLine(id: string, segments: LatLng[][] | null, now = Date.now()) {
    if (!segments) {
      await this.db.run('UPDATE activity SET matched_line = NULL, matched_distance = NULL, show_matched = 0, updated_at = ? WHERE id = ?', [now, id]);
      return;
    }
    const distance = segments.reduce((n, s) => n + lineLength(s), 0);
    await this.db.run('UPDATE activity SET matched_line = ?, matched_distance = ?, show_matched = 1, updated_at = ? WHERE id = ?', [
      JSON.stringify(segments.map((s) => encodePolyline(s, 6))),
      distance,
      now,
      id,
    ]);
  }

  /** Switches between the line matched to roads and the raw GPS line. */
  async showMatchedLine(id: string, show: boolean, now = Date.now()) {
    await this.db.run('UPDATE activity SET show_matched = ?, updated_at = ? WHERE id = ?', [show ? 1 : 0, now, id]);
  }

  /** The line matched to roads, or null when the recording was not matched. */
  async matchedLine(id: string): Promise<LatLng[][] | null> {
    const r = await this.db.get<{ matched_line: string | null }>('SELECT matched_line FROM activity WHERE id = ?', [id]);
    if (!r?.matched_line) return null;
    try {
      return (JSON.parse(r.matched_line) as string[]).map((e) => decodePolyline(e, 6));
    } catch {
      return null;
    }
  }

  /** Goes back to the elevations the phone recorded. */
  async revertElevations(id: string, now = Date.now()): Promise<Activity | null> {
    const p = await this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM gps_point WHERE activity_id = ? AND accuracy IS NOT NULL', [id]);
    await this.db.run('UPDATE activity SET elevation_source = ? WHERE id = ?', [(p?.n ?? 0) > 0 ? 'gps' : 'file', id]);
    return this.refreshStats(id, now);
  }

  /** Saves a finished activity in one step, for GPX imports. */
  async importFinished(input: { sport: Sport; name: string; segments: TrackPoint[][]; notes?: string }): Promise<string> {
    const startedAt = input.segments.flat().find((p) => p.time !== undefined)?.time ?? Date.now();
    const id = await this.start({ sport: input.sport, name: input.name, startedAt, elevationSource: 'file' });
    for (const [i, seg] of input.segments.entries()) await this.appendPoints(id, i, seg);
    const stats = computeTrackStats(input.segments, { elevationSource: 'file' });
    await this.finish(id, stats.duration);
    if (input.notes) await this.update(id, { notes: input.notes });
    return id;
  }

  async update(id: string, patch: Partial<Pick<Activity, 'name' | 'notes' | 'visibility' | 'sport' | 'gearId' | 'lineColor'>>, now = Date.now()) {
    const sets: string[] = [];
    const params: SqlValue[] = [];
    for (const [k, col] of [['name', 'name'], ['notes', 'notes'], ['visibility', 'visibility'], ['sport', 'sport'], ['gearId', 'gear_id'], ['lineColor', 'line_color']] as const) {
      if (patch[k] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(patch[k] as string | null);
      }
    }
    if (!sets.length) return;
    params.push(now, id);
    await this.db.run(`UPDATE activity SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, params);
  }

  async get(id: string): Promise<Activity | null> {
    const r = await this.db.get<ActivityRow>('SELECT * FROM activity WHERE id = ?', [id]);
    return r ? fromRow(r) : null;
  }

  /** An activity left recording or paused when the app was closed. */
  async findUnfinished(): Promise<Activity | null> {
    const r = await this.db.get<ActivityRow>("SELECT * FROM activity WHERE status != 'finished' ORDER BY started_at DESC LIMIT 1");
    return r ? fromRow(r) : null;
  }

  async list(options: { sport?: Sport; limit?: number; offset?: number } = {}): Promise<Activity[]> {
    const params: SqlValue[] = [];
    let where = "WHERE status = 'finished'";
    if (options.sport) {
      where += ' AND sport = ?';
      params.push(options.sport);
    }
    params.push(options.limit ?? 50, options.offset ?? 0);
    const rows = await this.db.all<ActivityRow>(`SELECT * FROM activity ${where} ORDER BY started_at DESC LIMIT ? OFFSET ?`, params);
    return rows.map(fromRow);
  }

  async delete(id: string) {
    await this.db.run('DELETE FROM activity WHERE id = ?', [id]);
  }

  async addPhoto(photo: Omit<ActivityPhoto, 'id' | 'stopId'> & { stopId?: string | null }): Promise<string> {
    const id = newId();
    await this.db.run(
      'INSERT INTO activity_photo (id, activity_id, path, lat, lon, taken_at, caption, stop_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, photo.activityId, photo.path, photo.lat, photo.lon, photo.takenAt, photo.caption, photo.stopId ?? null],
    );
    return id;
  }

  async photos(activityId: string): Promise<ActivityPhoto[]> {
    const rows = await this.db.all<PhotoRow>('SELECT * FROM activity_photo WHERE activity_id = ? ORDER BY taken_at', [activityId]);
    return rows.map(photoFromRow);
  }

  /** Adds a stop. Returns its id. */
  async addStop(input: { activityId: string; lat: number; lon: number; arrivedAt: number; leftAt?: number | null; name?: string; note?: string; auto?: boolean }, now = Date.now()): Promise<string> {
    const id = newId();
    await this.db.run(
      'INSERT INTO activity_stop (id, activity_id, lat, lon, arrived_at, left_at, name, note, auto, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, input.activityId, input.lat, input.lon, input.arrivedAt, input.leftAt ?? null, input.name ?? '', input.note ?? '', input.auto ? 1 : 0, now],
    );
    return id;
  }

  async stop(id: string): Promise<ActivityStop | null> {
    const r = await this.db.get<StopRow>('SELECT * FROM activity_stop WHERE id = ?', [id]);
    return r ? stopFromRow(r) : null;
  }

  /** Stops of one activity in the order they were reached. */
  async stops(activityId: string): Promise<ActivityStop[]> {
    const rows = await this.db.all<StopRow>('SELECT * FROM activity_stop WHERE activity_id = ? ORDER BY arrived_at', [activityId]);
    return rows.map(stopFromRow);
  }

  /** Number of stops per activity, for lists. */
  async stopCounts(): Promise<Record<string, number>> {
    const rows = await this.db.all<{ activity_id: string; n: number }>('SELECT activity_id, COUNT(*) AS n FROM activity_stop GROUP BY activity_id');
    return Object.fromEntries(rows.map((r) => [r.activity_id, r.n]));
  }

  async updateStop(id: string, patch: Partial<Pick<ActivityStop, 'name' | 'note' | 'place'>>) {
    const sets: string[] = [];
    const params: SqlValue[] = [];
    for (const k of ['name', 'note', 'place'] as const) {
      if (patch[k] !== undefined) {
        sets.push(`${k} = ?`);
        params.push(patch[k] as string | null);
      }
    }
    if (!sets.length) return;
    params.push(id);
    await this.db.run(`UPDATE activity_stop SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  /** Deletes a stop and its photos' rows. Returns the photo file paths so the caller can remove the files. */
  async deleteStop(id: string): Promise<string[]> {
    const rows = await this.db.all<{ path: string }>('SELECT path FROM activity_photo WHERE stop_id = ?', [id]);
    await this.db.transaction(async () => {
      await this.db.run('DELETE FROM activity_photo WHERE stop_id = ?', [id]);
      await this.db.run('DELETE FROM activity_stop WHERE id = ?', [id]);
    });
    return rows.map((r) => r.path);
  }

  /**
   * Finds the places a finished activity stood still and saves them as stops, once per activity.
   * Stops added by hand are kept; when one matches a found stay, it gets the stay's times instead of a duplicate.
   */
  async scanStops(id: string, options: { radius?: number; minDuration?: number } = {}): Promise<ActivityStop[]> {
    const a = await this.db.get<{ status: string; stops_scanned: number }>('SELECT status, stops_scanned FROM activity WHERE id = ?', [id]);
    if (!a || a.status !== 'finished' || a.stops_scanned) return this.stops(id);
    const found = detectStops(await this.segments(id), options);
    const saved = await this.stops(id);
    await this.db.transaction(async () => {
      for (const d of found) {
        const match = saved.find((s) => sameStop(s, d));
        if (match) {
          await this.db.run('UPDATE activity_stop SET arrived_at = MIN(arrived_at, ?), left_at = ? WHERE id = ?', [d.arrivedAt, Math.max(d.leftAt, match.arrivedAt), match.id]);
        } else {
          await this.db.run(
            'INSERT INTO activity_stop (id, activity_id, lat, lon, arrived_at, left_at, auto, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
            [newId(), id, d.lat, d.lon, d.arrivedAt, d.leftAt, Date.now()],
          );
        }
      }
      await this.db.run('UPDATE activity SET stops_scanned = 1 WHERE id = ?', [id]);
    });
    return this.stops(id);
  }

  /** Saves the looked-up start and end place names. An empty string means "looked up, nothing found". */
  async setPlaces(id: string, startPlace: string, endPlace: string) {
    await this.db.run('UPDATE activity SET start_place = ?, end_place = ? WHERE id = ?', [startPlace, endPlace, id]);
  }

  /** Every photo of every activity, newest first. */
  async allPhotos(): Promise<ActivityPhoto[]> {
    const rows = await this.db.all<PhotoRow>(
      `SELECT p.* FROM activity_photo p JOIN activity a ON a.id = p.activity_id ORDER BY COALESCE(p.taken_at, a.started_at) DESC`,
    );
    return rows.map(photoFromRow);
  }

  /**
   * Lat/lon of finished activities, thinned to about every `step`-th point, for the personal heatmap
   * and the profile map. Read in one query so it stays fast with many activities.
   */
  async allTracks(step = 4, limit = 300): Promise<Array<{ id: string; points: Array<{ lat: number; lon: number }> }>> {
    const s = Math.max(1, Math.floor(step));
    const rows = await this.db.all<{ activity_id: string; segment: number; lat: number; lon: number }>(
      `SELECT g.activity_id, g.segment, g.lat, g.lon FROM gps_point g
       JOIN (SELECT id FROM activity WHERE status = 'finished' ORDER BY started_at DESC LIMIT ?) a ON a.id = g.activity_id
       WHERE g.seq % ? = 0 ORDER BY g.activity_id, g.seq`,
      [limit, s],
    );
    const out: Array<{ id: string; points: Array<{ lat: number; lon: number }> }> = [];
    let key = '';
    for (const r of rows) {
      const k = `${r.activity_id}:${r.segment}`;
      if (k !== key) {
        out.push({ id: k, points: [] });
        key = k;
      }
      out[out.length - 1]!.points.push({ lat: r.lat, lon: r.lon });
    }
    return out.filter((t) => t.points.length > 1);
  }

  async deletePhoto(id: string) {
    await this.db.run('DELETE FROM activity_photo WHERE id = ?', [id]);
  }
}

const SPORT_LABEL: Record<Sport, string> = {
  hiking: 'Hike',
  walking: 'Walk',
  running: 'Run',
  'road-cycling': 'Road ride',
  'gravel-cycling': 'Gravel ride',
  'mountain-biking': 'Mountain bike ride',
  trekking: 'Trek',
  car: 'Drive',
  'two-wheeler': 'Ride',
  transit: 'Train or bus ride',
};

/** "Morning hike", "Evening run", from the local start time. */
export function defaultName(sport: Sport, startedAt: number): string {
  const h = new Date(startedAt).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  return `${part} ${SPORT_LABEL[sport].toLowerCase()}`;
}
