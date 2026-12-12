import type { LatLng, TrackPoint } from '../types';

export type ManeuverType =
  | 'depart'
  | 'straight'
  | 'slight-left'
  | 'slight-right'
  | 'left'
  | 'right'
  | 'sharp-left'
  | 'sharp-right'
  | 'keep-left'
  | 'keep-right'
  | 'u-turn'
  | 'roundabout'
  | 'arrive';

export interface Maneuver {
  type: ManeuverType;
  /** Index of the route coordinate where the maneuver happens. */
  index: number;
  /** Distance from route start to the maneuver, in metres. */
  distanceAlong: number;
  /** Way name after the maneuver, if known (for example "Ridge Trail"). */
  wayName?: string;
  /** Exit number for roundabouts. */
  exit?: number;
  /** Ready-made instruction text from the routing engine, used when present. */
  instruction?: string;
}

export interface NavigableRoute {
  coordinates: TrackPoint[];
  maneuvers: Maneuver[];
}

export interface NavigationState {
  /** Closest point on the route to the user. */
  snapped: LatLng;
  /** Index of the route segment the user is on. */
  segmentIndex: number;
  distanceAlong: number;
  distanceFromRoute: number;
  remainingDistance: number;
  totalDistance: number;
  nextManeuver: Maneuver | null;
  distanceToNextManeuver: number | null;
  offRoute: boolean;
  arrived: boolean;
  /** Bearing from the user to the nearest route point, for return-to-route guidance. */
  bearingToRoute: number;
}
