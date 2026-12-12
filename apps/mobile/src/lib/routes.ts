import type { Sport, TrackPoint } from '@tracking/core';
import type { NewRoute, Repositories, RouteWaypoint, SavedRoute } from '@tracking/db';
import type { PlannedRoute } from '@tracking/providers';
import type { ActiveRoute } from './session';
import { SPORT_INFO } from './sports';

export function defaultRouteName(sport: Sport, waypoints: Array<{ name?: string }>): string {
  const a = waypoints[0]?.name;
  const b = waypoints[waypoints.length - 1]?.name;
  if (a && b && a !== b) return `${a} to ${b}`;
  if (a) return `${SPORT_INFO[sport].short} from ${a}`;
  return `${SPORT_INFO[sport].label} route, ${new Date().toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

export function toNewRoute(p: PlannedRoute, sport: Sport, name: string, waypoints: RouteWaypoint[], options: Record<string, unknown> | null = null): NewRoute {
  return {
    name,
    description: '',
    sport,
    source: 'planned',
    coordinates: p.coordinates,
    maneuvers: p.maneuvers,
    waypoints,
    segments: p.segments,
    distance: p.distance,
    duration: p.duration,
    gain: p.gain,
    loss: p.loss,
    maxEle: p.maxEle,
    minEle: p.minEle,
    difficulty: p.difficulty,
    routingOptions: { provider: p.provider, surfaces: p.surfaces, wayTypes: p.wayTypes, ...options },
  };
}

export function activeRouteFrom(r: Pick<SavedRoute, 'id' | 'name' | 'coordinates' | 'maneuvers'>): ActiveRoute {
  const last = r.coordinates[r.coordinates.length - 1] as TrackPoint;
  return { id: r.id, name: r.name, coordinates: r.coordinates, maneuvers: r.maneuvers, destination: { lat: last.lat, lon: last.lon } };
}

/** Saves the planner's current route, or updates the route being edited. */
export async function savePlanned(repos: Repositories, p: PlannedRoute, sport: Sport, waypoints: RouteWaypoint[], editingId: string | null, name?: string): Promise<string> {
  if (editingId) {
    const existing = await repos.routes.get(editingId);
    if (existing) {
      await repos.routes.update(editingId, toNewRoute(p, sport, name ?? existing.name, waypoints));
      return editingId;
    }
  }
  return repos.routes.create(toNewRoute(p, sport, name ?? defaultRouteName(sport, waypoints), waypoints));
}

export function savedBreakdown(r: SavedRoute): { surfaces: PlannedRoute['surfaces']; wayTypes: PlannedRoute['wayTypes'] } {
  const o = (r.routingOptions ?? {}) as { surfaces?: PlannedRoute['surfaces']; wayTypes?: PlannedRoute['wayTypes'] };
  if (o.surfaces?.length) return { surfaces: o.surfaces, wayTypes: o.wayTypes ?? [] };
  // Imported routes: build the breakdown from stored segments.
  const total = r.segments.reduce((n, s) => n + s.distance, 0) || 1;
  const by = new Map<string, number>();
  for (const s of r.segments) if (s.surface) by.set(s.surface, (by.get(s.surface) ?? 0) + s.distance);
  return { surfaces: [...by].map(([label, distance]) => ({ label, distance, percent: (distance / total) * 100 })), wayTypes: [] };
}
