import type { MapKeyId } from '@tracking/providers';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';

/**
 * The user's own free keys for optional map sources (Esri satellite, Ordnance Survey, NLS Finland, NASA FIRMS).
 * Kept in the phone's secure storage, never in the database or backups.
 */
type Keys = Record<MapKeyId, string>;

const IDS: MapKeyId[] = ['esri', 'os', 'nls', 'firms'];
let cache: Keys | null = null;
const listeners = new Set<(k: Keys) => void>();

async function load(): Promise<Keys> {
  if (cache) return cache;
  const entries = await Promise.all(IDS.map(async (id) => [id, (await SecureStore.getItemAsync(`map_key_${id}`)) ?? ''] as const));
  cache = Object.fromEntries(entries) as Keys;
  return cache;
}

export async function getMapKey(id: MapKeyId): Promise<string> {
  return (await load())[id];
}

export async function setMapKey(id: MapKeyId, value: string): Promise<void> {
  const v = value.trim();
  if (v) await SecureStore.setItemAsync(`map_key_${id}`, v);
  else await SecureStore.deleteItemAsync(`map_key_${id}`);
  cache = { ...(await load()), [id]: v };
  for (const l of listeners) l(cache);
}

/** All map keys; re-renders when one is changed in Settings. */
export function useMapKeys(): Keys | null {
  const [keys, setKeys] = useState<Keys | null>(cache);
  useEffect(() => {
    let live = true;
    load().then((k) => live && setKeys(k));
    listeners.add(setKeys);
    return () => {
      live = false;
      listeners.delete(setKeys);
    };
  }, []);
  return keys;
}
