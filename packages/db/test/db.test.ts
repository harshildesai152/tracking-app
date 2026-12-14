import type { TrackPoint } from '@tracking/core';
import { describe, expect, it } from 'vitest';
import { distanceToService, exportBackup, importBackup, migrate, SCHEMA_VERSION } from '../src';
import { memoryRepos } from './helpers';

const line = (n: number, start = 0): TrackPoint[] =>
  Array.from({ length: n }, (_, i) => ({ lat: 46.5 + (start + i) * 0.001, lon: 7.9, ele: 1000 + i * 2, time: 1_700_000_000_000 + (start + i) * 10_000 }));

const newRoute = (name: string) => ({
  name,
  description: '',
  sport: 'hiking' as const,
  source: 'planned' as const,
  coordinates: line(20),
  maneuvers: [],
  waypoints: [
    { lat: 46.5, lon: 7.9, kind: 'start' as const, name: 'Start' },
    { lat: 46.519, lon: 7.9, kind: 'end' as const },
  ],
  segments: [{ fromIndex: 0, toIndex: 19, surface: 'gravel', distance: 2100 }],
  distance: 2100,
  duration: 1_800_000,
  gain: 38,
  loss: 0,
  maxEle: 1038,
  minEle: 1000,
  difficulty: 'easy' as const,
  routingOptions: null,
});

describe('database', () => {
  it('migrates to the latest version and is idempotent', async () => {
    const r = await memoryRepos();
    expect((await migrate(r.db)).from).toBe(SCHEMA_VERSION);
  });

  it('saves steps on an activity and keeps them in a backup', async () => {
    const r = await memoryRepos();
    const id = await r.activities.start({ sport: 'walking', routeId: null, lineColor: null, elevationSource: 'gps' });
    expect((await r.activities.get(id))?.steps).toBeNull();
    await r.activities.setSteps(id, 1234.4);
    expect((await r.activities.get(id))?.steps).toBe(1234);
    const b = await memoryRepos();
    await importBackup(b.db, JSON.parse(JSON.stringify(await exportBackup(r.db))));
    expect((await b.activities.get(id))?.steps).toBe(1234);
  });

  it('keeps saved songs in order, moves and removes them, and leaves them out of backups', async () => {
    const r = await memoryRepos();
    const a = await r.music.add({ title: 'One', filePath: 'file:///music/a.mp3' }, 1);
    const b = await r.music.add({ title: 'Two', artist: 'Band', filePath: 'file:///music/b.mp3', sizeBytes: 10 }, 2);
    const c = await r.music.add({ title: 'Three', filePath: 'file:///music/c.mp3' }, 3);
    expect((await r.music.list()).map((t) => t.title)).toEqual(['One', 'Two', 'Three']);
    await r.music.move(c, -1);
    await r.music.move(a, -1);
    expect((await r.music.list()).map((t) => t.title)).toEqual(['One', 'Three', 'Two']);
    await r.music.rename(b, 'Second', 'Other band');
    await r.music.setDuration(b, 181.5);
    expect(await r.music.get(b)).toMatchObject({ title: 'Second', artist: 'Other band', durationS: 181.5 });
    await r.music.remove(a);
    expect((await r.music.list()).map((t) => t.id)).toEqual([c, b]);
    expect((await r.settings.getAll()).musicMode).toBe('ask');
    const backup = await exportBackup(r.db);
    expect(Object.keys(backup.tables)).not.toContain('music_track');
  });

  it('keeps trail notes on a route, copies them with it and removes them with it', async () => {
    const r = await memoryRepos();
    const id = await r.routes.create(newRoute('Notes'), 1000);
    const n = await r.routes.addNote({ routeId: id, lat: 46.505, lon: 7.9, kind: 'water', text: ' Spring ' }, 2000);
    await r.routes.addNote({ routeId: id, lat: 46.51, lon: 7.9, kind: 'campsite' }, 3000);
    await r.routes.updateNote(n, { kind: 'hazard', text: 'Dry in August' }, 4000);
    const notes = await r.routes.notes(id);
    expect(notes.map((x) => [x.kind, x.text])).toEqual([
      ['hazard', 'Dry in August'],
      ['campsite', ''],
    ]);
    expect(await r.routes.noteCounts()).toEqual({ [id]: 2 });
    const copy = await r.routes.duplicate(id, 5000);
    expect((await r.routes.notes(copy)).length).toBe(2);
    const backup = await exportBackup(r.db);
    expect(backup.tables.route_note).toHaveLength(4);
    await r.routes.deleteNote(n);
    await r.routes.delete(id);
    expect(await r.routes.notes(id)).toEqual([]);
    await importBackup(r.db, backup);
    expect((await r.routes.notes(id)).length).toBe(2);
  });

  it('saves, lists, searches, updates and deletes routes', async () => {
    const { routes } = await memoryRepos();
    const id = await routes.create(newRoute('Lake 100%_loop'), 1000);
    await routes.create(newRoute('Ridge walk'), 2000);
    const got = await routes.get(id);
    expect(got?.coordinates).toHaveLength(20);
    expect(got?.coordinates[3]?.lat).toBeCloseTo(46.503, 6);
    expect(got?.coordinates[3]?.ele).toBe(1006);
    expect(got?.waypoints[0]?.name).toBe('Start');
    expect(got?.segments[0]?.surface).toBe('gravel');
    expect((await routes.list({ search: '100%_' })).map((x) => x.name)).toEqual(['Lake 100%_loop']);
    expect((await routes.list()).map((x) => x.name)).toEqual(['Ridge walk', 'Lake 100%_loop']);
    await routes.update(id, { ...newRoute('Renamed'), coordinates: line(5) }, 3000);
    const upd = await routes.get(id);
    expect(upd?.name).toBe('Renamed');
    expect(upd?.coordinates).toHaveLength(5);
    expect(upd?.createdAt).toBe(1000);
    await routes.delete(id);
    expect(await routes.get(id)).toBeNull();
  });

  it('records an activity in segments and computes stats on finish', async () => {
    const { activities, stats } = await memoryRepos();
    const id = await activities.start({ sport: 'hiking', startedAt: 1_700_000_000_000 });
    await activities.appendPoints(id, 0, line(30));
    await activities.appendPoints(id, 1, line(30, 40));
    expect(await activities.findUnfinished()).not.toBeNull();
    const segs = await activities.segments(id);
    expect(segs).toHaveLength(2);
    const done = await activities.finish(id, 700_000, 1_700_000_700_000);
    expect(done.status).toBe('finished');
    expect(done.distance).toBeGreaterThan(5000);
    expect(done.distance).toBeLessThan(7000);
    expect(await activities.findUnfinished()).toBeNull();
    const t = await stats.totals();
    expect(t.activities).toBe(1);
    const tracks = await activities.allTracks(4);
    expect(tracks).toHaveLength(2);
    expect(tracks[0]!.points.length).toBeGreaterThan(5);
    await activities.addPhoto({ activityId: id, path: 'a.jpg', lat: null, lon: null, takenAt: 5, caption: '' });
    await activities.addPhoto({ activityId: id, path: 'b.jpg', lat: null, lon: null, takenAt: 9, caption: '' });
    expect((await activities.allPhotos()).map((p) => p.path)).toEqual(['b.jpg', 'a.jpg']);
    expect((await activities.get(id))?.startPlace).toBeNull();
    await activities.setPlaces(id, 'Ring Road, Surat', 'Dumas Beach, Surat');
    const named = await activities.get(id);
    expect([named?.startPlace, named?.endPlace]).toEqual(['Ring Road, Surat', 'Dumas Beach, Surat']);
  });

  it('keeps the vehicle type with a car recording', async () => {
    const { activities } = await memoryRepos();
    const id = await activities.start({ sport: 'car', routeId: null });
    expect((await activities.get(id))?.sport).toBe('car');
  });

  it('keeps settings with defaults and ignores unknown keys', async () => {
    const { settings, db } = await memoryRepos();
    expect((await settings.getAll()).fitnessLevel).toBe(3);
    await settings.set('fitnessLevel', 5);
    await settings.set('privacyZone', { lat: 1, lon: 2, radius: 500 });
    await db.run("INSERT INTO app_settings (key, value) VALUES ('nope', '1')");
    const all = await settings.getAll();
    expect(all.fitnessLevel).toBe(5);
    expect(all.privacyZone?.radius).toBe(500);
    expect('nope' in all).toBe(false);
  });

  it('tracks gear distance from finished activities', async () => {
    const { gear, activities } = await memoryRepos();
    const bike = await gear.create({ name: 'Gravel bike', kind: 'bike', startDistance: 1000_000, serviceEvery: 1_500_000, isPrimary: true });
    const a = await activities.importFinished({ sport: 'gravel-cycling', name: 'Ride', segments: [line(50)] });
    await activities.update(a, { gearId: bike });
    const g = await gear.get(bike);
    expect(g?.activityCount).toBe(1);
    expect(g?.totalDistance).toBeGreaterThan(1_005_000);
    expect(distanceToService(g!)).toBeLessThan(1_500_000);
    await gear.markServiced(bike);
    expect(distanceToService((await gear.get(bike))!)).toBe(1_500_000);
    await gear.delete(bike);
    expect((await activities.get(a))?.gearId).toBeNull();
  });

  it('keeps the line colour, corrects elevation from map data and can go back', async () => {
    const { activities } = await memoryRepos();
    const id = await activities.start({ sport: 'running', startedAt: 1_700_000_000_000, lineColor: '#C2185B' });
    const pts = line(30).map((p) => ({ ...p, accuracy: 5 }));
    await activities.appendPoints(id, 0, pts);
    const done = await activities.finish(id, 300_000);
    expect(done.lineColor).toBe('#C2185B');
    expect(done.elevationSource).toBe('gps');
    expect(done.statsVersion).toBeGreaterThan(0);
    const gpsGain = done.gain;
    expect(gpsGain).toBeGreaterThan(40);
    // Flat map elevations: the climb goes away and the phone's own values are kept.
    const fixed = await activities.setMapElevations(id, pts.map(() => 500));
    expect(fixed?.elevationSource).toBe('map');
    expect(fixed?.gain).toBe(0);
    expect(fixed?.maxEle).toBe(500);
    expect((await activities.segments(id))[0]![3]!.ele).toBe(500);
    const back = await activities.revertElevations(id);
    expect(back?.elevationSource).toBe('gps');
    expect(back?.gain).toBeCloseTo(gpsGain, 6);
    await expect(activities.setMapElevations(id, [1, 2])).rejects.toThrow('do not match');
    await activities.update(id, { lineColor: '#1E6B94' });
    expect((await activities.get(id))?.lineColor).toBe('#1E6B94');
  });

  it('turns old Android heights into sea-level heights once, and keeps the raw fixes', async () => {
    const r = await memoryRepos();
    const id = await r.activities.start({ sport: 'two-wheeler', startedAt: 1_700_000_000_000 });
    // Pretend this was recorded before heights were converted.
    await r.db.run('UPDATE activity SET height_datum = NULL WHERE id = ?', [id]);
    const pts: TrackPoint[] = line(30).map((p) => ({ ...p, ele: -22, accuracy: 6, speed: 5 }));
    // A Wi-Fi position without a speed, 300 m off the road: stored, but not part of the line.
    pts.splice(15, 0, { lat: 46.515, lon: 7.904, time: pts[14]!.time! + 1000, accuracy: 20 });
    await r.activities.appendPoints(id, 0, pts);
    await r.activities.finish(id, 300_000);
    expect((await r.activities.segments(id, { raw: true }))[0]).toHaveLength(31);
    expect((await r.activities.segments(id))[0]).toHaveLength(30);
    expect(await r.activities.fixHeightDatum((_lat, _lon, ele) => ele + 57)).toBe(1);
    expect(await r.activities.fixHeightDatum((_lat, _lon, ele) => ele + 57)).toBe(0);
    expect((await r.activities.get(id))?.statsVersion).toBe(0);
    expect(await r.activities.refreshOutdatedStats()).toBe(1);
    const a = await r.activities.get(id);
    expect(a?.minEle).toBeCloseTo(35, 6);
    expect(a?.maxEle).toBeCloseTo(35, 6);
    // The 300 s timer included waiting for GPS; elapsed is now the recorded span.
    expect(a?.elapsed).toBeLessThan(300_000);
  });

  it('stores places, collections and offline regions', async () => {
    const { places, collections, offline } = await memoryRepos();
    const p = await places.create({ name: 'Viewpoint bench', lat: 46.5, lon: 7.9, kind: 'viewpoint', notes: 'Best before 10:00' });
    await places.update(p, { photoPath: 'file:///x.jpg' });
    expect((await places.get(p))?.photoPath).toBe('file:///x.jpg');
    const c = await collections.create('Weekend');
    await collections.addItem(c, 'place', p);
    await collections.addItem(c, 'place', p);
    expect((await collections.list())[0]?.itemCount).toBe(1);
    const r = await offline.createRegion({ name: 'Test', west: 7.8, south: 46.4, east: 8, north: 46.6, minZoom: 8, maxZoom: 14, styleUrl: 's', source: 'download' });
    expect((await offline.regions())[0]?.id).toBe(r);
  });

  it('saves stops with photos, finds stops where the track stood still, and keeps them in backups', async () => {
    const r = await memoryRepos();
    const id = await r.activities.start({ sport: 'walking', startedAt: 0 });
    const pts: { lat: number; lon: number; time: number; accuracy: number }[] = [];
    let t = 0;
    // Walk 300 m north, stand 5 minutes, walk on, stand 4 minutes, walk on.
    const walk = (fromM: number, metres: number) => {
      for (let d = 0; d <= metres; d += 7) pts.push({ lat: 21 + (fromM + d) / 111195, lon: 72, time: (t += 5000), accuracy: 5 });
    };
    const stand = (atM: number, seconds: number) => {
      for (let s = 0; s < seconds; s += 5) pts.push({ lat: 21 + (atM + Math.sin(s) * 8) / 111195, lon: 72, time: (t += 5000), accuracy: 12 });
    };
    walk(0, 300);
    stand(300, 300);
    walk(300, 300);
    // A stop added by hand during the second stand.
    const handAt = t + 30_000;
    stand(600, 240);
    walk(600, 300);
    await r.activities.appendPoints(id, 0, pts);
    const manual = await r.activities.addStop({ activityId: id, lat: 21 + 600 / 111195, lon: 72, arrivedAt: handAt, name: 'Tea stall' });
    await r.activities.addPhoto({ activityId: id, path: 'file:///tea.jpg', lat: 21, lon: 72, takenAt: handAt, caption: '', stopId: manual });
    await r.activities.finish(id, t);
    const stops = await r.activities.stops(id);
    expect(stops).toHaveLength(2);
    expect(stops[0]?.auto).toBe(true);
    expect(stops[1]?.id).toBe(manual);
    expect(stops[1]?.name).toBe('Tea stall');
    expect(stops[1]!.leftAt! - stops[1]!.arrivedAt).toBeGreaterThan(200_000);
    expect((await r.activities.photos(id))[0]?.stopId).toBe(manual);
    expect(await r.activities.stopCounts()).toEqual({ [id]: 2 });
    // Scanning again adds nothing.
    expect(await r.activities.scanStops(id)).toHaveLength(2);
    await r.activities.updateStop(stops[0]!.id, { name: 'Bench', note: 'Shade' });
    expect((await r.activities.stop(stops[0]!.id))?.note).toBe('Shade');
    const backup = JSON.parse(JSON.stringify(await exportBackup(r.db)));
    const b = await memoryRepos();
    await importBackup(b.db, backup);
    expect((await b.activities.stops(id)).map((s) => s.name)).toEqual(['Bench', 'Tea stall']);
    expect(await r.activities.deleteStop(manual)).toEqual(['file:///tea.jpg']);
    expect(await r.activities.photos(id)).toHaveLength(0);
    expect(await r.activities.stops(id)).toHaveLength(1);
  });

  it('round-trips a backup and rejects foreign files', async () => {
    const a = await memoryRepos();
    await a.routes.create(newRoute('Backed up'));
    await a.settings.set('profileName', 'Asha');
    const id = await a.activities.importFinished({ sport: 'running', name: 'Run', segments: [line(10)] });
    const backup = JSON.parse(JSON.stringify(await exportBackup(a.db)));
    const b = await memoryRepos();
    const { rows } = await importBackup(b.db, backup);
    expect(rows).toBeGreaterThan(10);
    expect((await b.routes.list())[0]?.name).toBe('Backed up');
    expect((await b.settings.getAll()).profileName).toBe('Asha');
    expect((await b.activities.segments(id))[0]).toHaveLength(10);
    await expect(importBackup(b.db, { format: 'other' })).rejects.toThrow('not a Tracking App backup');
    await expect(importBackup(b.db, { ...backup, schemaVersion: 99 })).rejects.toThrow('newer version');
  });
});
