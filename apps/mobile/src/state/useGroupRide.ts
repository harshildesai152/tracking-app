import { useSyncExternalStore } from 'react';
import { groupRide, type GroupRideState } from '../lib/groupRide';

export function useGroupRide(): GroupRideState {
  return useSyncExternalStore(groupRide.subscribe, () => groupRide.snapshot);
}
