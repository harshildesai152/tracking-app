import { ellipsoidToSeaLevel } from '@tracking/core';
import { Platform } from 'react-native';
import { openRepositories, type Repositories, type SqlDriver, type SqlValue } from '@tracking/db';
import * as SQLite from 'expo-sqlite';

/**
 * Wraps expo-sqlite in the shared SqlDriver interface.
 * Top-level transactions are queued so two screens can't interleave writes inside one.
 */
function driverFor(db: SQLite.SQLiteDatabase): SqlDriver {
  let depth = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const params = (p?: readonly SqlValue[]) => (p ?? []) as SQLite.SQLiteBindParams;
  const driver: SqlDriver = {
    exec: (sql) => db.execAsync(sql),
    async run(sql, p) {
      const r = await db.runAsync(sql, params(p));
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    all: (sql, p) => db.getAllAsync(sql, params(p)),
    async get(sql, p) {
      return (await db.getFirstAsync(sql, params(p))) ?? undefined;
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      const runIt = async () => {
        const name = `sp${depth}`;
        depth++;
        await db.execAsync(`SAVEPOINT ${name}`);
        try {
          const out = await fn();
          await db.execAsync(`RELEASE ${name}`);
          return out;
        } catch (e) {
          await db.execAsync(`ROLLBACK TO ${name}; RELEASE ${name}`);
          throw e;
        } finally {
          depth--;
        }
      };
      if (depth > 0) return runIt();
      const next = queue.then(runIt, runIt);
      queue = next.catch(() => undefined);
      return next;
    },
  };
  return driver;
}

let opening: Promise<Repositories> | null = null;

/** Opens (and migrates) the app database once; later calls share it, including background tasks. */
export function getRepos(): Promise<Repositories> {
  if (!opening) {
    opening = (async () => {
      const db = await SQLite.openDatabaseAsync('tracking.db');
      await db.execAsync('PRAGMA journal_mode = WAL');
      const repos = await openRepositories(driverFor(db));
      // Once per older activity: Android heights become sea-level heights. Must finish before
      // recording resumes, so new points and old ones use the same datum.
      await repos.activities.fixHeightDatum(
        Platform.OS === 'android' ? (lat, lon, ele) => ellipsoidToSeaLevel(lat, lon, ele) : null,
      );
      // Numbers worked out with older rules are redone in the background.
      void repos.activities.refreshOutdatedStats().catch(() => undefined);
      return repos;
    })();
    opening.catch(() => {
      opening = null;
    });
  }
  return opening;
}
