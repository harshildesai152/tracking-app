/**
 * Where Firebase keeps the sign-in on this phone.
 *
 * The sign-in (including the token that keeps a person signed in) goes into the phone's
 * encrypted storage, which Android's backup leaves out. Builds before 79 kept it in the
 * app's plain storage: the first read moves it across, so nobody is signed out by the update.
 * If the encrypted storage does not work on a phone, the plain storage is used as before.
 */
import Storage from 'expo-sqlite/kv-store';
import * as SecureStore from 'expo-secure-store';

/** Encrypted storage keys may only hold letters, digits, dots, dashes and underscores. */
function secureKey(key: string): string {
  return `fbauth_${key.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

let secureWorks = true;

export const authStorage = {
  async getItem(key: string): Promise<string | null> {
    if (secureWorks) {
      try {
        const v = await SecureStore.getItemAsync(secureKey(key));
        if (v !== null) return v;
      } catch {
        secureWorks = false;
      }
    }
    const old = await Storage.getItem(key);
    if (old !== null && secureWorks) {
      try {
        await SecureStore.setItemAsync(secureKey(key), old);
        await Storage.removeItem(key);
      } catch {
        secureWorks = false;
      }
    }
    return old;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (secureWorks) {
      try {
        await SecureStore.setItemAsync(secureKey(key), value);
        await Storage.removeItem(key).catch(() => {});
        return;
      } catch {
        secureWorks = false;
      }
    }
    await Storage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(secureKey(key)).catch(() => {});
    await Storage.removeItem(key).catch(() => {});
  },
};
