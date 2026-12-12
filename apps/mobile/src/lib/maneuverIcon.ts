import type { ManeuverType } from '@tracking/core';
import type { IconName } from '../components/ui';

export const MANEUVER_ICON: Record<ManeuverType, IconName> = {
  depart: 'navigation',
  straight: 'straight',
  'slight-left': 'turn-slight-left',
  'slight-right': 'turn-slight-right',
  left: 'turn-left',
  right: 'turn-right',
  'sharp-left': 'turn-sharp-left',
  'sharp-right': 'turn-sharp-right',
  'keep-left': 'fork-left',
  'keep-right': 'fork-right',
  'u-turn': 'u-turn-left',
  roundabout: 'roundabout-right',
  arrive: 'flag',
};
