import { useSyncExternalStore } from 'react';
import { groupAlerts, type ShownGroupAlert } from '../lib/groupWatch';

/** The newest group ride alert still on show, or null. */
export function useGroupAlert(): ShownGroupAlert | null {
  return useSyncExternalStore(groupAlerts.subscribe, () => groupAlerts.current);
}
