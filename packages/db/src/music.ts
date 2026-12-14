import type { SqlDriver } from './driver';
import { newId } from './ids';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  /** Where the audio file is kept in the app's own storage. */
  filePath: string;
  durationS: number | null;
  sizeBytes: number | null;
  sortOrder: number;
  createdAt: number;
}

interface TrackRow {
  id: string;
  title: string;
  artist: string;
  file_path: string;
  duration_s: number | null;
  size_bytes: number | null;
  sort_order: number;
  created_at: number;
}

const fromRow = (r: TrackRow): MusicTrack => ({
  id: r.id,
  title: r.title,
  artist: r.artist,
  filePath: r.file_path,
  durationS: r.duration_s,
  sizeBytes: r.size_bytes,
  sortOrder: r.sort_order,
  createdAt: r.created_at,
});

/** Songs saved inside the app, in play order. */
export class MusicRepository {
  constructor(private readonly db: SqlDriver) {}

  async list(): Promise<MusicTrack[]> {
    const rows = await this.db.all<TrackRow>('SELECT * FROM music_track ORDER BY sort_order, created_at');
    return rows.map(fromRow);
  }

  async get(id: string): Promise<MusicTrack | null> {
    const r = await this.db.get<TrackRow>('SELECT * FROM music_track WHERE id = ?', [id]);
    return r ? fromRow(r) : null;
  }

  /** Adds a song at the end of the list. */
  async add(
    input: { title: string; artist?: string; filePath: string; durationS?: number | null; sizeBytes?: number | null; id?: string },
    now = Date.now(),
  ): Promise<string> {
    const id = input.id ?? newId();
    const last = await this.db.get<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM music_track');
    await this.db.run(
      'INSERT INTO music_track (id, title, artist, file_path, duration_s, size_bytes, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, input.title, input.artist ?? '', input.filePath, input.durationS ?? null, input.sizeBytes ?? null, (last?.m ?? -1) + 1, now],
    );
    return id;
  }

  async rename(id: string, title: string, artist?: string): Promise<void> {
    if (artist === undefined) await this.db.run('UPDATE music_track SET title = ? WHERE id = ?', [title, id]);
    else await this.db.run('UPDATE music_track SET title = ?, artist = ? WHERE id = ?', [title, artist, id]);
  }

  async setDuration(id: string, durationS: number): Promise<void> {
    await this.db.run('UPDATE music_track SET duration_s = ? WHERE id = ?', [durationS, id]);
  }

  /** Moves a song one place up (-1) or down (+1) in the list. */
  async move(id: string, by: -1 | 1): Promise<void> {
    const list = await this.list();
    const i = list.findIndex((t) => t.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    const order = list.map((t) => t.id);
    [order[i], order[j]] = [order[j] as string, order[i] as string];
    await this.db.transaction(async () => {
      for (let k = 0; k < order.length; k++) await this.db.run('UPDATE music_track SET sort_order = ? WHERE id = ?', [k, order[k] as string]);
    });
  }

  async remove(id: string): Promise<void> {
    await this.db.run('DELETE FROM music_track WHERE id = ?', [id]);
  }
}
