import type { UnitSystem } from '../units';
import {
  APPROACHING_DESTINATION_PHRASE,
  ARRIVED_PHRASE,
  BACK_ON_ROUTE_PHRASE,
  approachPhrase,
  continuePhrase,
  nowPhrase,
  offRoutePhrase,
} from './phrases';
import type { NavigationState } from './types';

export interface AnnouncerOptions {
  units?: UnitSystem;
  /** Far announcement distance in metres; scaled up at cycling speeds. */
  farDistance?: number;
  /** Near announcement distance in metres. */
  nearDistance?: number;
  /** "Now" announcement distance in metres. */
  nowDistance?: number;
  /** Minimum time between repeated off-route warnings, in milliseconds. */
  offRouteRepeat?: number;
  /** Announce "continue straight" when the next turn is further than this (metres). */
  longStretch?: number;
}

type Stage = 'continue' | 'far' | 'near' | 'now';

/**
 * Decides what to say, and makes sure each instruction is said once per stage.
 * It is pure logic: the app passes the spoken text to the platform's speech engine.
 */
export class Announcer {
  private readonly opts: Required<AnnouncerOptions>;
  private spoken = new Set<string>();
  private lastOffRouteAt = -Infinity;
  private wasOffRoute = false;
  private approachingSaid = false;
  private arrivedSaid = false;

  constructor(options: AnnouncerOptions = {}) {
    this.opts = {
      units: options.units ?? 'metric',
      farDistance: options.farDistance ?? 500,
      nearDistance: options.nearDistance ?? 150,
      nowDistance: options.nowDistance ?? 25,
      offRouteRepeat: options.offRouteRepeat ?? 30_000,
      longStretch: options.longStretch ?? 2000,
    };
  }

  setUnits(units: UnitSystem) {
    this.opts.units = units;
  }

  /**
   * @param speed current speed in m/s, used to announce earlier when moving fast
   * @param now current time in milliseconds
   */
  next(state: NavigationState, speed = 0, now = Date.now()): string | null {
    const { units } = this.opts;
    if (state.arrived) {
      if (this.arrivedSaid) return null;
      this.arrivedSaid = true;
      return ARRIVED_PHRASE;
    }
    if (state.offRoute) {
      this.wasOffRoute = true;
      if (now - this.lastOffRouteAt < this.opts.offRouteRepeat) return null;
      this.lastOffRouteAt = now;
      return offRoutePhrase(state.distanceFromRoute, state.bearingToRoute, units);
    }
    if (this.wasOffRoute) {
      this.wasOffRoute = false;
      this.lastOffRouteAt = -Infinity;
      return BACK_ON_ROUTE_PHRASE;
    }
    const m = state.nextManeuver;
    const d = state.distanceToNextManeuver;
    if (!m || d === null) return null;

    // At cycling speed give roughly 30 seconds of warning instead of a fixed distance.
    const scale = Math.max(1, (speed * 30) / this.opts.nearDistance);
    const far = this.opts.farDistance * scale;
    const near = this.opts.nearDistance * scale;
    const nowD = this.opts.nowDistance * Math.min(scale, 2);

    // Near the end there is one message only; arrival itself comes from state.arrived.
    if (m.type === 'arrive' && d <= near) {
      if (this.approachingSaid) return null;
      this.approachingSaid = true;
      return APPROACHING_DESTINATION_PHRASE;
    }

    let stage: Stage | null = null;
    if (d <= nowD) stage = 'now';
    else if (d <= near) stage = 'near';
    else if (d <= far) stage = 'far';
    else if (d >= this.opts.longStretch) stage = 'continue';
    if (!stage) return null;

    const key = `${m.index}:${stage}`;
    if (this.spoken.has(key)) return null;
    // Once a stage is spoken, the further-away stages for this maneuver are never said late.
    const order: Stage[] = ['continue', 'far', 'near', 'now'];
    for (const s of order.slice(0, order.indexOf(stage) + 1)) this.spoken.add(`${m.index}:${s}`);

    if (stage === 'continue') return continuePhrase(d, units);
    if (stage === 'now') return nowPhrase(m);
    return approachPhrase(m, d, units);
  }

  reset() {
    this.spoken.clear();
    this.lastOffRouteAt = -Infinity;
    this.wasOffRoute = false;
    this.approachingSaid = false;
    this.arrivedSaid = false;
  }
}
