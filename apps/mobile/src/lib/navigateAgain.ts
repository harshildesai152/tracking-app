import type { TrackPoint } from '@tracking/core';
import type { Activity, Repositories } from '@tracking/db';
import { router } from 'expo-router';
import { routeFromLine } from './importLine';
import { activeRouteFrom } from './routes';
import { session } from './session';

/** Moved here from Route history in 0.2.34 so a saved activity can use it too. */
export /** Saves a recorded line as a route, or reuses the one saved from it before, then starts navigation. */
async function navigateAlong(repos: Repositories, points: TrackPoint[], name: string, sport: Activity['sport'], joined?: { starts: number[]; names: string[] }, saved?: () => void) {
  if (points.length < 2) throw new Error('This route has no GPS line to follow.');
  const existing = (await repos.routes.list({ limit: 10_000 })).find((r) => r.source === 'recorded' && r.name === name);
  let route = existing ? await repos.routes.get(existing.id) : null;
  if (!route) {
    const id = await repos.routes.create(await routeFromLine(points, { name, sport, source: 'recorded', lookUpElevation: false, joined }));
    route = await repos.routes.get(id);
    saved?.();
  }
  if (!route) throw new Error('The route could not be saved.');
  await session.start(sport, activeRouteFrom(route));
  router.push('/navigate');
}
