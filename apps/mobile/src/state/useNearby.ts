import { useSyncExternalStore } from 'react';
import { nearbyLink, type NearbyState } from '../lib/groupNearby';

export function useNearby(): NearbyState {
  return useSyncExternalStore(nearbyLink.subscribe, () => nearbyLink.snapshot);
}
