import type { Sport } from '@tracking/core';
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
