import { isMotorised, type Sport } from '@tracking/core';
import type { IconName } from '../components/ui';

export const SPORT_INFO: Record<Sport, { label: string; short: string; icon: IconName; tone: 'primary' | 'secondary' | 'tertiary' }> = {
  hiking: { label: 'Hiking', short: 'Hike', icon: 'hiking', tone: 'primary' },
  walking: { label: 'Walking', short: 'Walk', icon: 'directions-walk', tone: 'primary' },
  running: { label: 'Running', short: 'Run', icon: 'directions-run', tone: 'secondary' },
  trekking: { label: 'Trekking', short: 'Trek', icon: 'landscape', tone: 'primary' },
  'gravel-cycling': { label: 'Gravel', short: 'Gravel', icon: 'directions-bike', tone: 'primary' },
  'mountain-biking': { label: 'Mountain bike', short: 'MTB', icon: 'terrain', tone: 'secondary' },
  'road-cycling': { label: 'Road cycling', short: 'Road', icon: 'pedal-bike', tone: 'tertiary' },
  car: { label: 'Car', short: 'Car', icon: 'directions-car', tone: 'tertiary' },
  'two-wheeler': { label: 'Two-wheeler', short: 'Two-wheeler', icon: 'two-wheeler', tone: 'secondary' },
  // Added in 0.2.31. Not in SPORT_ORDER, so it never shows in route planning.
  transit: { label: 'Train or bus', short: 'Train/bus', icon: 'train', tone: 'tertiary' },
};

/** Order used in the planner's sport rail. */
export const SPORT_ORDER: Sport[] = ['hiking', 'gravel-cycling', 'mountain-biking', 'road-cycling', 'running', 'walking', 'trekking', 'car', 'two-wheeler'];

/** Every type a recording can have: the planner's list plus train or bus (added in 0.2.31). */
export const RECORD_SPORTS: Sport[] = [...SPORT_ORDER, 'transit'];

/** Sports on foot or by bike, without the vehicles. */
export const OUTDOOR_SPORTS: Sport[] = SPORT_ORDER.filter((s) => s !== 'car' && s !== 'two-wheeler');

export const isCycling = (s: Sport) => s === 'road-cycling' || s === 'gravel-cycling' || s === 'mountain-biking';

/** Show speed (km/h) instead of pace (min/km). */
export const usesSpeed = (s: Sport) => isCycling(s) || s === 'car' || s === 'two-wheeler' || s === 'transit';

/** Fitness or travel: the one switch that sorts activities across the app (added in 0.2.34). */
export type TrackMode = 'all' | 'fitness' | 'travel';

/** Car, two-wheeler and train or bus are travel; everything on foot or by bike is fitness. */
export const isTravel = (s: Sport) => isMotorised(s);

/** Whether an activity of this type shows while the switch is on this mode. */
export const inMode = (s: Sport, mode: TrackMode) => mode === 'all' || (mode === 'travel') === isTravel(s);

/** Recording types for a mode, in the usual order. */
export const modeSports = (mode: TrackMode): Sport[] => RECORD_SPORTS.filter((s) => inMode(s, mode));

export const MODE_INFO: Record<TrackMode, { label: string; icon: IconName; empty: string }> = {
  fitness: { label: 'Fitness', icon: 'directions-run', empty: 'walks, runs, hikes and rides' },
  travel: { label: 'Travel', icon: 'commute', empty: 'car, two-wheeler, train and bus trips' },
  all: { label: 'Both', icon: 'apps', empty: 'activities' },
};
