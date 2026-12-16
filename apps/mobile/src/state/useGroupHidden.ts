import { useSyncExternalStore } from 'react';
import { groupHidden } from '../lib/groupShare';

/** True while this phone holds back its position because it is inside the privacy zone. */
export function useGroupHidden(): boolean {
  return useSyncExternalStore(groupHidden.subscribe, () => groupHidden.value);
}
