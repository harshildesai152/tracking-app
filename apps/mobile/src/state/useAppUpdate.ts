import { useSyncExternalStore } from 'react';
import { appUpdate } from '../lib/appUpdate';

export function useAppUpdate() {
  return useSyncExternalStore(appUpdate.subscribe, () => appUpdate.snapshot);
}
