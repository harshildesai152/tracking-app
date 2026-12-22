import { describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '../src';
import { memoryRepos } from './helpers';

describe('group tracks', () => {
  it('saves other riders\x27 tracks with an activity, survives a backup, and goes when the activity is deleted', async () => {
    const r = await memoryRepos();
    const id = await r.activities.start({ sport: 'two-wheeler', startedAt: 1000 });
    await r.groupTracks.save(id, [
      { rider: 'u2', name: 'L3', color: '#1E88E5', points: [{ lat: 21.1, lon: 72.8 }, { lat: 21.2, lon: 72.9 }] },
      { rider: 'u3', name: 'Too short', color: '#000000', points: [{ lat: 1, lon: 1 }] },
    ]);
    expect((await r.groupTracks.forActivity(id)).map((t) => [t.name, t.points.length])).toEqual([['L3', 2]]);
    expect(await r.groupTracks.counts()).toEqual({ [id]: 1 });
    const b = await memoryRepos();
    await importBackup(b.db, JSON.parse(JSON.stringify(await exportBackup(r.db))));
    expect((await b.groupTracks.forActivity(id)).length).toBe(1);
    await r.activities.delete(id);
    expect(await r.groupTracks.forActivity(id)).toEqual([]);
  });
});
