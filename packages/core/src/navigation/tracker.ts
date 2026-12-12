import { bearing, cumulativeDistances, haversine, projectOnLine } from '../geo';
import type { TrackPoint } from '../types';
import type { Maneuver, NavigableRoute, NavigationState } from './types';

export interface TrackerOptions {
  /** Distance from the route (metres) that counts as off route, before accuracy is added. */
  offRouteDistance?: number;
  /** Consecutive fixes beyond the limit needed before declaring off route. */
  offRouteFixes?: number;
  /** Distance to the destination (metres) at which the user has arrived. */
  arrivalDistance?: number;
  /** How far ahead (metres along the route) to search from the last position. */
  searchAhead?: number;
  /** How far back (metres along the route) to search, to tolerate GPS lag. */
  searchBehind?: number;
}

/**
 * Follows a user's progress along a route from GPS fixes. It searches near the last known
 * position first, so a route that crosses or doubles back on itself does not make the user
 * jump to the wrong part of it, and only searches the whole route when that fails.
 */
export class RouteTracker {
  readonly route: NavigableRoute;
  private readonly cum: number[];
  private readonly total: number;
  private readonly opts: Required<TrackerOptions>;
  private lastIndex = 0;
  private lastAlong = 0;
  private strikes = 0;
  private offRoute = false;
  private arrived = false;

  constructor(route: NavigableRoute, options: TrackerOptions = {}) {
    if (route.coordinates.length < 2) throw new Error('RouteTracker: a route needs at least two points');
    this.route = route;
    this.cum = cumulativeDistances(route.coordinates);
    this.total = this.cum[this.cum.length - 1] as number;
    this.opts = {
      offRouteDistance: options.offRouteDistance ?? 30,
      offRouteFixes: options.offRouteFixes ?? 3,
      arrivalDistance: options.arrivalDistance ?? 25,
      searchAhead: options.searchAhead ?? 400,
      searchBehind: options.searchBehind ?? 60,
    };
  }

  get totalDistance(): number {
    return this.total;
  }

  private indexAt(distance: number): number {
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((this.cum[mid] as number) <= distance) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  update(fix: TrackPoint): NavigationState {
    const coords = this.route.coordinates;
    const from = this.indexAt(Math.max(0, this.lastAlong - this.opts.searchBehind));
    const to = this.indexAt(Math.min(this.total, this.lastAlong + this.opts.searchAhead));
    let proj = projectOnLine(fix, coords, this.cum, from, Math.max(from, to));
    const limit = this.opts.offRouteDistance + Math.min(fix.accuracy ?? 0, 50);
    if (!proj || proj.distance > limit) {
      const global = projectOnLine(fix, coords, this.cum);
      if (global && (!proj || global.distance < proj.distance)) proj = global;
    }
    if (!proj) throw new Error('RouteTracker: projection failed');

    if (proj.distance > limit) {
      this.strikes++;
      if (this.strikes >= this.opts.offRouteFixes) this.offRoute = true;
    } else {
      this.strikes = 0;
      // Hysteresis: only clear the off-route state once clearly back on the line.
      if (!this.offRoute || proj.distance < limit * 0.6) this.offRoute = false;
    }

    if (!this.offRoute) {
      this.lastIndex = proj.index;
      this.lastAlong = proj.distanceAlong;
    }

    const along = this.offRoute ? this.lastAlong : proj.distanceAlong;
    const end = coords[coords.length - 1] as TrackPoint;
    if (!this.arrived && this.total - along <= this.opts.arrivalDistance && haversine(fix, end) <= this.opts.arrivalDistance * 2) {
      this.arrived = true;
    }

    const next = this.nextManeuverAfter(along);
    return {
      snapped: proj.point,
      segmentIndex: this.offRoute ? this.lastIndex : proj.index,
      distanceAlong: along,
      distanceFromRoute: proj.distance,
      remainingDistance: Math.max(0, this.total - along),
      totalDistance: this.total,
      nextManeuver: next,
      distanceToNextManeuver: next ? Math.max(0, next.distanceAlong - along) : null,
      offRoute: this.offRoute,
      arrived: this.arrived,
      bearingToRoute: bearing(fix, proj.point),
    };
  }

  private nextManeuverAfter(along: number): Maneuver | null {
    // A maneuver counts as passed once the user is 10 m beyond it.
    for (const m of this.route.maneuvers) {
      if (m.type === 'depart') continue;
      if (m.distanceAlong > along - 10) return m;
    }
    return null;
  }
}
