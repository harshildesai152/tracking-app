import { compassName } from '../geo';
import type { UnitSystem } from '../units';
import type { Maneuver, ManeuverType } from './types';

const ACTION: Record<ManeuverType, string> = {
  depart: 'Start',
  straight: 'continue straight',
  'slight-left': 'bear left',
  'slight-right': 'bear right',
  left: 'turn left',
  right: 'turn right',
  'sharp-left': 'turn sharp left',
  'sharp-right': 'turn sharp right',
  'keep-left': 'keep left',
  'keep-right': 'keep right',
  'u-turn': 'make a U-turn',
  roundabout: 'enter the roundabout',
  arrive: 'you will reach your destination',
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Distance rounded the way people say it: "200 meters", "1.5 kilometers", "a quarter mile". */
export function spokenDistance(metres: number, units: UnitSystem = 'metric'): string {
  if (units === 'imperial') {
    const feet = metres / 0.3048;
    if (feet < 1000) {
      const rounded = Math.max(50, Math.round(feet / 50) * 50);
      return `${rounded} feet`;
    }
    const miles = metres / 1609.344;
    const r = Math.round(miles * 10) / 10;
    return `${r} ${r === 1 ? 'mile' : 'miles'}`;
  }
  if (metres < 1000) {
    const step = metres < 100 ? 10 : 50;
    const rounded = Math.max(step, Math.round(metres / step) * step);
    return `${rounded} meters`;
  }
  const km = Math.round(metres / 100) / 10;
  return `${km} ${km === 1 ? 'kilometer' : 'kilometers'}`;
}

export function maneuverAction(m: Maneuver): string {
  let action = ACTION[m.type];
  if (m.type === 'roundabout' && m.exit) action = `at the roundabout, take exit ${m.exit}`;
  if (m.wayName && m.type !== 'arrive' && m.type !== 'depart') action += ` onto ${m.wayName}`;
  return action;
}

/** "In 200 meters, turn left onto Ridge Trail." */
export function approachPhrase(m: Maneuver, distance: number, units: UnitSystem = 'metric'): string {
  if (m.type === 'arrive') return `In ${spokenDistance(distance, units)}, you will reach your destination.`;
  return `In ${spokenDistance(distance, units)}, ${maneuverAction(m)}.`;
}

/** "Turn left now." */
export function nowPhrase(m: Maneuver): string {
  if (m.type === 'arrive') return 'You have arrived at your destination.';
  return `${capitalize(maneuverAction(m))} now.`;
}

export function continuePhrase(distance: number, units: UnitSystem = 'metric'): string {
  return `Continue straight for ${spokenDistance(distance, units)}.`;
}

export function offRoutePhrase(distanceFromRoute: number, bearingToRoute: number, units: UnitSystem = 'metric'): string {
  return `You are off route. Head ${compassName(bearingToRoute)} for ${spokenDistance(distanceFromRoute, units)} to return to the route.`;
}

export const BACK_ON_ROUTE_PHRASE = 'You are back on route.';
export const APPROACHING_DESTINATION_PHRASE = 'You are approaching your destination.';
export const ARRIVED_PHRASE = 'You have arrived at your destination.';
