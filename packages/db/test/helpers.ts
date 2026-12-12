import { DatabaseSync } from 'node:sqlite';
import { fromSyncDatabase, openRepositories, type SyncDatabase } from '../src';

export async function memoryRepos() {
  const raw = new DatabaseSync(':memory:');
  return openRepositories(fromSyncDatabase(raw as unknown as SyncDatabase));
}
