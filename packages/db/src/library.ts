import type { SqlDriver } from './driver';
import { newId } from './ids';

export interface Collection {
  id: string;
  name: string;
  description: string;
  itemCount: number;
  createdAt: number;
  updatedAt: number;
}

export type CollectionItemType = 'route' | 'activity' | 'place';

export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: string;
  notes: string;
  photoPath: string | null;
  createdAt: number;
}

export class CollectionRepository {
  constructor(private readonly db: SqlDriver) {}

  async create(name: string, description = '', now = Date.now()): Promise<string> {
    const id = newId();
    await this.db.run('INSERT INTO collection (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, name, description, now, now]);
    return id;
  }

  async list(): Promise<Collection[]> {
    return this.db.all(
      `SELECT c.id, c.name, c.description, c.created_at AS createdAt, c.updated_at AS updatedAt,
        (SELECT COUNT(*) FROM collection_item i WHERE i.collection_id = c.id) AS itemCount
       FROM collection c ORDER BY c.updated_at DESC`,
    );
  }

  async rename(id: string, name: string, description?: string, now = Date.now()) {
    await this.db.run('UPDATE collection SET name = ?, description = COALESCE(?, description), updated_at = ? WHERE id = ?', [name, description ?? null, now, id]);
  }

  async delete(id: string) {
    await this.db.run('DELETE FROM collection WHERE id = ?', [id]);
  }

  async addItem(collectionId: string, type: CollectionItemType, itemId: string, now = Date.now()) {
    await this.db.transaction(async () => {
      const row = await this.db.get<{ n: number | null }>('SELECT MAX(position) AS n FROM collection_item WHERE collection_id = ?', [collectionId]);
      await this.db.run(
        'INSERT OR IGNORE INTO collection_item (collection_id, item_type, item_id, position) VALUES (?, ?, ?, ?)',
        [collectionId, type, itemId, (row?.n ?? -1) + 1],
      );
      await this.db.run('UPDATE collection SET updated_at = ? WHERE id = ?', [now, collectionId]);
    });
  }

  async removeItem(collectionId: string, type: CollectionItemType, itemId: string) {
    await this.db.run('DELETE FROM collection_item WHERE collection_id = ? AND item_type = ? AND item_id = ?', [collectionId, type, itemId]);
  }

  async items(collectionId: string): Promise<Array<{ type: CollectionItemType; id: string }>> {
    const rows = await this.db.all<{ item_type: CollectionItemType; item_id: string }>(
      'SELECT item_type, item_id FROM collection_item WHERE collection_id = ? ORDER BY position',
      [collectionId],
    );
    return rows.map((r) => ({ type: r.item_type, id: r.item_id }));
  }
}

const PLACE_COLUMNS = 'id, name, lat, lon, kind, notes, photo_path AS photoPath, created_at AS createdAt';

export class PlaceRepository {
  constructor(private readonly db: SqlDriver) {}

  async create(p: Omit<SavedPlace, 'id' | 'createdAt' | 'photoPath'> & { photoPath?: string | null }, now = Date.now()): Promise<string> {
    const id = newId();
    await this.db.run('INSERT INTO saved_place (id, name, lat, lon, kind, notes, photo_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      id, p.name, p.lat, p.lon, p.kind, p.notes, p.photoPath ?? null, now,
    ]);
    return id;
  }

  async update(id: string, p: Partial<Pick<SavedPlace, 'name' | 'kind' | 'notes' | 'photoPath'>>) {
    const cur = await this.get(id);
    if (!cur) return;
    const next = { ...cur, ...p };
    await this.db.run('UPDATE saved_place SET name = ?, kind = ?, notes = ?, photo_path = ? WHERE id = ?', [next.name, next.kind, next.notes, next.photoPath, id]);
  }

  async get(id: string): Promise<SavedPlace | null> {
    return (await this.db.get<SavedPlace>(`SELECT ${PLACE_COLUMNS} FROM saved_place WHERE id = ?`, [id])) ?? null;
  }

  async list(): Promise<SavedPlace[]> {
    return this.db.all(`SELECT ${PLACE_COLUMNS} FROM saved_place ORDER BY created_at DESC`);
  }

  /** Offline search over saved places by name. */
  async search(text: string, limit = 20): Promise<SavedPlace[]> {
    return this.db.all(
      `SELECT ${PLACE_COLUMNS} FROM saved_place WHERE name LIKE ? ESCAPE '\\' ORDER BY name LIMIT ?`,
      [`%${text.replace(/[%_\\]/g, (m) => `\\${m}`)}%`, limit],
    );
  }

  async delete(id: string) {
    await this.db.run('DELETE FROM saved_place WHERE id = ?', [id]);
  }
}
