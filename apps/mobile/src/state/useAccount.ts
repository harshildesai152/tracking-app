import { useSyncExternalStore } from 'react';
import { account } from '../lib/account';

export function useAccount() {
  return useSyncExternalStore(account.subscribe, () => account.snapshot);
}
