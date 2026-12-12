import type { ProviderContext } from '@tracking/providers';
import * as SecureStore from 'expo-secure-store';

/** Sent to open services that ask apps to identify themselves. Carries no personal data. */
export const USER_AGENT = 'TrackingApp/0.1 (open-source outdoor navigation app)';

export function providerContext(signal?: AbortSignal): ProviderContext {
  return {
    fetch: (url, init) => fetch(url, init),
    userAgent: USER_AGENT,
    ...(signal ? { signal } : {}),
  };
}

const ORS_KEY = 'ors_api_key';

/** The user's own openrouteservice key, kept in the device's secure storage, never in the database or backups. */
export async function getOrsKey(): Promise<string> {
  return (await SecureStore.getItemAsync(ORS_KEY)) ?? '';
}

export async function setOrsKey(key: string): Promise<void> {
  const k = key.trim();
  if (k) await SecureStore.setItemAsync(ORS_KEY, k);
  else await SecureStore.deleteItemAsync(ORS_KEY);
}
