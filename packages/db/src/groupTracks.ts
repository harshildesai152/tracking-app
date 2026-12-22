import type { LatLng } from '@tracking/core';
import type { SqlDriver } from './driver';
import { newId } from './ids';

/** Another rider's track from a group ride, kept with your own activity (added in build 87). */
export interface GroupTrack {
  id: string;
  activityId: string;
  rider: string;
  name: string;
  color: string;
  points: LatLng[];
}

interface Row {
  id: string;
  activity_id: string;
  rider: string;
  name: string;
  color: string;
  points: string;
}

function parse(r: Row): GroupTrack {
  let points: LatLng[] = [];
  try {
    const raw = JSON.parse(r.points) as unknown;
    if (Array.isArray(raw)) points = raw.filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([lat, lon]) => ({ lat, lon }));
  } catch {
    // an empty track
  }
  return { id: r.id, activityId: r.activity_id, rider: r.rider, name: r.name, color: r.color, points };
}

export class GroupTrackRepository {
  constructor(private readonly db: SqlDriver) {}

  /** Replaces the other riders' tracks saved with an activity. */
  async save(activityId: string, tracks: ReadonlyArray<{ rider: string; name: string; color: string; points: readonly LatLng[] }>, now = Date.now()) {
    await this.db.transaction(async () => {
      await this.db.run('DELETE FROM group_track WHERE activity_id = ?', [activityId]);
      for (const t of tracks) {
        if (t.points.length < 2) continue;
        const pts = JSON.stringify(t.points.map((p) => [Math.round(p.lat * 1e6) / 1e6, Math.round(p.lon * 1e6) / 1e6]));
        await this.db.run('INSERT INTO group_track (id, activity_id, rider, name, color, points, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [newId(), activityId, t.rider, t.name.slice(0, 40), t.color, pts, now]);
      }
    });
  }

  async forActivity(activityId: string): Promise<GroupTrack[]> {
    return (await this.db.all<Row>('SELECT id, activity_id, rider, name, color, points FROM group_track WHERE activity_id = ? ORDER BY name', [activityId])).map(parse);
  }

  /** Which activities have group tracks, and how many. */
  async counts(): Promise<Record<string, number>> {
    const rows = await this.db.all<{ activity_id: string; n: number }>('SELECT activity_id, COUNT(*) AS n FROM group_track GROUP BY activity_id');
    return Object.fromEntries(rows.map((r) => [r.activity_id, Number(r.n)]));
  }
}
