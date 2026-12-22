import { ActivityRepository } from './activities';
import type { SqlDriver } from './driver';
import { GearRepository } from './gear';
import { GroupTrackRepository } from './groupTracks';
import { CollectionRepository, PlaceRepository } from './library';
import { migrate } from './migrations';
import { MusicRepository } from './music';
import { CacheRepository, OfflineRepository } from './offline';
import { RouteRepository } from './routes';
import { SettingsRepository } from './settings';
import { StatsRepository } from './stats';

export * from './activities';
export * from './backup';
export * from './driver';
export * from './gear';
export * from './groupTracks';
export * from './ids';
export * from './library';
export * from './migrations';
export * from './music';
export * from './offline';
export * from './routes';
export * from './settings';
export * from './stats';

export interface Repositories {
  db: SqlDriver;
  routes: RouteRepository;
  activities: ActivityRepository;
  stats: StatsRepository;
  settings: SettingsRepository;
  collections: CollectionRepository;
  places: PlaceRepository;
  offline: OfflineRepository;
  cache: CacheRepository;
  gear: GearRepository;
  music: MusicRepository;
  groupTracks: GroupTrackRepository;
}

/** Migrates the database and returns every repository over it. */
export async function openRepositories(db: SqlDriver): Promise<Repositories> {
  await migrate(db);
  return {
    db,
    routes: new RouteRepository(db),
    activities: new ActivityRepository(db),
    stats: new StatsRepository(db),
    settings: new SettingsRepository(db),
    collections: new CollectionRepository(db),
    places: new PlaceRepository(db),
    offline: new OfflineRepository(db),
    cache: new CacheRepository(db),
    gear: new GearRepository(db),
    music: new MusicRepository(db),
    groupTracks: new GroupTrackRepository(db),
  };
}
