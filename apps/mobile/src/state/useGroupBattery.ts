import { useSyncExternalStore } from 'react';
import { groupBattery } from '../lib/groupBattery';

/** True while the battery is under 15% and not charging, so group positions go out every 10 seconds. */
export function useGroupLowBattery(): boolean {
  return useSyncExternalStore(groupBattery.subscribe, () => groupBattery.low);
}
