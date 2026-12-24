/**
 * Watches the other riders in a group ride and says when one stops for a while,
 * leaves the route this phone follows, or has not been heard from for a while.
 * Each alert is said once, and again only after the rider moves on, comes back to
 * the route or is heard again. It has no app code: the caller passes in the riders.
 */
import { cumulativeDistances, haversine, projectOnLine } from './geo';
import type { LatLng } from './types';
import type { RiderTrack } from './groupRide';

/** A rider who stays within 30 m for 3 minutes, after moving, has stopped. */
export const GROUP_STOP_MS = 3 * 60_000;
export const GROUP_STOP_M = 30;
/** More than 150 m from the route for 30 seconds is off the route; back within 100 m is on it again. */
export const GROUP_OFF_ROUTE_M = 150;
export const GROUP_BACK_ON_ROUTE_M = 100;
export const GROUP_OFF_ROUTE_MS = 30_000;
/** Nothing heard for 2 minutes, after being heard, is lost contact. */
export const GROUP_LOST_MS = 2 * 60_000;

export type GroupAlertKind = 'stopped' | 'offRoute' | 'lost';

export interface GroupAlert {
  rider: string;
  kind: GroupAlertKind;
  /** Metres from the route, for offRoute. */
  distance?: number;
}

interface Watch {
  anchor: { lat: number; lon: number; t: number } | null;
  moved: boolean;
  stopped: boolean;
  offSince: number | null;
  offRoute: boolean;
  lost: boolean;
}

export interface WatchRoute {
  line: readonly LatLng[];
  cumulative: readonly number[];
}

export function watchRoute(line: readonly LatLng[] | null | undefined): WatchRoute | null {
  if (!line || line.length < 2) return null;
  return { line, cumulative: cumulativeDistances(line) };
}

export class GroupWatch {
  private readonly riders = new Map<string, Watch>();

  /** Forgets everything, for example when the group ends. */
  reset() {
    this.riders.clear();
  }

  /**
   * Looks at the riders now and returns new alerts.
   * `now` is this phone's clock; positions carry the rider's phone time.
   */
  check(now: number, tracks: readonly RiderTrack[], route: WatchRoute | null): GroupAlert[] {
    const out: GroupAlert[] = [];
    const seen = new Set<string>();
    for (const tr of tracks) {
      seen.add(tr.rider);
      const p = tr.latest;
      if (!p) continue;
      let w = this.riders.get(tr.rider);
      if (!w) {
        w = { anchor: null, moved: false, stopped: false, offSince: null, offRoute: false, lost: false };
        this.riders.set(tr.rider, w);
      }

      // Build 97: a rider who paused sends nothing on purpose, so no alerts about them.
      if (p.paused) {
        w.lost = false;
        continue;
      }

      // Lost contact.
      const quiet = now - tr.heardAt;
      if (quiet >= GROUP_LOST_MS) {
        if (!w.lost) {
          w.lost = true;
          out.push({ rider: tr.rider, kind: 'lost' });
        }
        continue;
      }
      w.lost = false;

      // Stopped.
      if (!w.anchor) w.anchor = { lat: p.lat, lon: p.lon, t: p.t };
      else if (haversine(w.anchor, p) > GROUP_STOP_M) {
        w.anchor = { lat: p.lat, lon: p.lon, t: p.t };
        w.moved = true;
        w.stopped = false;
      } else if (w.moved && !w.stopped && p.t - w.anchor.t >= GROUP_STOP_MS) {
        w.stopped = true;
        out.push({ rider: tr.rider, kind: 'stopped' });
      }

      // Off the route this phone follows.
      if (!route) {
        w.offSince = null;
        w.offRoute = false;
        continue;
      }
      const proj = projectOnLine(p, route.line, route.cumulative);
      const d = proj ? proj.distance : 0;
      if (d > GROUP_OFF_ROUTE_M) {
        if (w.offSince === null) w.offSince = now;
        if (!w.offRoute && now - w.offSince >= GROUP_OFF_ROUTE_MS) {
          w.offRoute = true;
          out.push({ rider: tr.rider, kind: 'offRoute', distance: Math.round(d) });
        }
      } else if (d <= GROUP_BACK_ON_ROUTE_M) {
        w.offSince = null;
        w.offRoute = false;
      }
    }
    for (const id of [...this.riders.keys()]) if (!seen.has(id)) this.riders.delete(id);
    return out;
  }
}

/** The words for an alert, such as "Ravi has stopped". */
export function groupAlertText(a: GroupAlert, name: string): { title: string; text: string } {
  switch (a.kind) {
    case 'stopped':
      return { title: `${name} has stopped`, text: `${name} has not moved for 3 minutes.` };
    case 'offRoute':
      return { title: `${name} left the route`, text: `${name} is about ${a.distance ?? GROUP_OFF_ROUTE_M} m from the route you follow.` };
    case 'lost':
      return { title: `Nothing heard from ${name}`, text: `Nothing came from ${name} for 2 minutes. They may have no signal.` };
  }
}
