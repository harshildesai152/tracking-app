import type { SqlDriver } from './driver';

/**
 * Ordered schema migrations. Never edit a migration that has shipped; add a new one.
 * The applied version is kept in SQLite's `PRAGMA user_version`.
 */
export const MIGRATIONS: readonly string[] = [
  /* 1: initial schema */ `
CREATE TABLE user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  photo_path TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE saved_route (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sport TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('planned', 'imported', 'recorded')),
  geometry TEXT NOT NULL,
  elevations TEXT,
  maneuvers TEXT,
  distance_m REAL NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  gain_m REAL NOT NULL DEFAULT 0,
  loss_m REAL NOT NULL DEFAULT 0,
  max_ele REAL,
  min_ele REAL,
  difficulty TEXT,
  surfaces TEXT,
  routing_options TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_route_updated ON saved_route (updated_at DESC);
CREATE INDEX idx_route_sport ON saved_route (sport);

CREATE TABLE route_waypoint (
  route_id TEXT NOT NULL REFERENCES saved_route (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  name TEXT,
  kind TEXT NOT NULL DEFAULT 'via',
  PRIMARY KEY (route_id, position)
) WITHOUT ROWID;

CREATE TABLE route_segment (
  route_id TEXT NOT NULL REFERENCES saved_route (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  from_index INTEGER NOT NULL,
  to_index INTEGER NOT NULL,
  surface TEXT,
  way_type TEXT,
  distance_m REAL NOT NULL,
  PRIMARY KEY (route_id, position)
) WITHOUT ROWID;

CREATE TABLE activity (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sport TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('recording', 'paused', 'finished')),
  route_id TEXT REFERENCES saved_route (id) ON DELETE SET NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  distance_m REAL NOT NULL DEFAULT 0,
  moving_ms INTEGER NOT NULL DEFAULT 0,
  avg_speed REAL NOT NULL DEFAULT 0,
  max_speed REAL NOT NULL DEFAULT 0,
  gain_m REAL NOT NULL DEFAULT 0,
  loss_m REAL NOT NULL DEFAULT 0,
  max_ele REAL,
  min_ele REAL,
  notes TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_activity_started ON activity (started_at DESC);
CREATE INDEX idx_activity_sport ON activity (sport, started_at);

CREATE TABLE gps_point (
  activity_id TEXT NOT NULL REFERENCES activity (id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  segment INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  ele REAL,
  time INTEGER,
  accuracy REAL,
  speed REAL,
  heading REAL,
  PRIMARY KEY (activity_id, seq)
) WITHOUT ROWID;

CREATE TABLE activity_photo (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activity (id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  lat REAL,
  lon REAL,
  taken_at INTEGER,
  caption TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_photo_activity ON activity_photo (activity_id);

CREATE TABLE collection (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE collection_item (
  collection_id TEXT NOT NULL REFERENCES collection (id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('route', 'activity', 'place')),
  item_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (collection_id, item_type, item_id)
) WITHOUT ROWID;

CREATE TABLE saved_place (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  kind TEXT NOT NULL DEFAULT 'pin',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE offline_region (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  west REAL NOT NULL,
  south REAL NOT NULL,
  east REAL NOT NULL,
  north REAL NOT NULL,
  min_zoom INTEGER NOT NULL,
  max_zoom INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('download', 'import')),
  style_url TEXT,
  file_path TEXT,
  routing_graph_path TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'downloading', 'paused', 'complete', 'incomplete', 'failed')),
  bytes INTEGER NOT NULL DEFAULT 0,
  verified_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE map_download (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES offline_region (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('tiles', 'elevation', 'routing', 'places')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'downloading', 'paused', 'complete', 'failed')),
  total INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_download_region ON map_download (region_id);

-- Tiles stored once and shared by every region that needs them (web storage only;
-- MapLibre Native de-duplicates its own offline packs).
CREATE TABLE stored_tile (
  source TEXT NOT NULL,
  z INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (source, z, x, y)
) WITHOUT ROWID;

CREATE TABLE region_tile (
  region_id TEXT NOT NULL REFERENCES offline_region (id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  z INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  PRIMARY KEY (region_id, source, z, x, y)
) WITHOUT ROWID;
CREATE INDEX idx_region_tile_tile ON region_tile (source, z, x, y);

CREATE TABLE weather_cache (
  key TEXT PRIMARY KEY,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE place_cache (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  tags TEXT NOT NULL DEFAULT '{}',
  fetched_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX idx_place_kind ON place_cache (kind);
CREATE INDEX idx_place_lat_lon ON place_cache (lat, lon);
`,
  /* 2: gear and richer saved places */ `
CREATE TABLE gear (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  start_distance_m REAL NOT NULL DEFAULT 0,
  service_every_m REAL,
  service_at_m REAL,
  retired INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
ALTER TABLE activity ADD COLUMN gear_id TEXT REFERENCES gear (id) ON DELETE SET NULL;
CREATE INDEX idx_activity_gear ON activity (gear_id);
ALTER TABLE saved_place ADD COLUMN photo_path TEXT;
`,
  // Start and end place names for the timeline, looked up once and kept.
  `
ALTER TABLE activity ADD COLUMN start_place TEXT;
ALTER TABLE activity ADD COLUMN end_place TEXT;
`,
  // Recorded line colour, where the elevations came from, which version of the stats maths
  // was used, and elevations looked up from an elevation model ("correct elevation").
  `
ALTER TABLE activity ADD COLUMN line_color TEXT;
ALTER TABLE activity ADD COLUMN elevation_source TEXT;
ALTER TABLE activity ADD COLUMN stats_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE gps_point ADD COLUMN map_ele REAL;
`,
  // Stops along a recording, added by hand or found where the track stood still, with photos.
  `
CREATE TABLE activity_stop (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activity (id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  arrived_at INTEGER NOT NULL,
  left_at INTEGER,
  name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  auto INTEGER NOT NULL DEFAULT 0,
  place TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_stop_activity ON activity_stop (activity_id);
ALTER TABLE activity_photo ADD COLUMN stop_id TEXT REFERENCES activity_stop (id) ON DELETE SET NULL;
ALTER TABLE activity ADD COLUMN stops_scanned INTEGER NOT NULL DEFAULT 0;
`,
  // Which height the phone's altitudes are measured from. Null for activities recorded before
  // Android heights were turned from the WGS84 ellipsoid into heights above sea level.
  `
ALTER TABLE activity ADD COLUMN height_datum TEXT;
`,
  // The recorded line matched to the road and path network ("match to roads"), kept beside the
  // GPS points so it can be switched off again.
  `
ALTER TABLE activity ADD COLUMN matched_line TEXT;
ALTER TABLE activity ADD COLUMN matched_distance REAL;
ALTER TABLE activity ADD COLUMN show_matched INTEGER NOT NULL DEFAULT 0;
`,
  // Trail notes: water, campsites, hazards and the like, marked by the user along a saved route.
  `
CREATE TABLE route_note (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES saved_route (id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_note_route ON route_note (route_id);
`,
  // Steps counted by the phone's step sensor while recording. Null when not counted.
  `
ALTER TABLE activity ADD COLUMN steps INTEGER;
`,
  // Songs saved inside the app for the music player. The audio files live in the app's own
  // storage; this table keeps their names and play order. Not part of backups, like the files.
  `
CREATE TABLE music_track (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL,
  duration_s REAL,
  size_bytes INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
`,
  // Added in build 87: other riders' tracks from a group ride, saved with your own activity when
  // you finish. They stay on this phone only and are deleted with the activity.
  `
CREATE TABLE group_track (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activity (id) ON DELETE CASCADE,
  rider TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  points TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX group_track_activity ON group_track (activity_id);
`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Applies pending migrations. Safe to call on every app start. */
export async function migrate(db: SqlDriver): Promise<{ from: number; to: number }> {
  await db.exec('PRAGMA foreign_keys = ON');
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const from = row?.user_version ?? 0;
  if (from > SCHEMA_VERSION) {
    throw new Error(`Database version ${from} is newer than this app (${SCHEMA_VERSION}). Update the app.`);
  }
  for (let v = from; v < SCHEMA_VERSION; v++) {
    await db.transaction(async () => {
      await db.exec(MIGRATIONS[v] as string);
      await db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return { from, to: SCHEMA_VERSION };
}
