/**
 * Tells the admin when a newer Admin app is out. It reads the same small version.json that each
 * build publishes for the main app, and offers the Admin app file from that same public release.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { BUILD } from './firebase';

export const RELEASES_REPO = 'harshildesai152/tracking-app-releases';

export interface AdminUpdate {
  build: number;
  url: string;
}

export async function checkAdminUpdate(): Promise<AdminUpdate | null> {
  try {
    const res = await fetch(`https://github.com/${RELEASES_REPO}/releases/latest/download/version.json`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const raw = (await res.json()) as { build?: unknown; admin?: unknown };
    const build = typeof raw.build === 'number' && Number.isInteger(raw.build) ? raw.build : 0;
    if (raw.admin !== true || build <= BUILD) return null;
    // The address is built here, never read from the file.
    return { build, url: `https://github.com/${RELEASES_REPO}/releases/download/build-${build}/tracking-admin.apk` };
  } catch {
    return null;
  }
}

/**
 * Downloads the Admin app file inside the app, then opens Android's own installer, the same way
 * Tracking App updates itself (added in build 82). `onProgress` gets 0 to 1.
 */
export async function installAdminUpdate(upd: AdminUpdate, onProgress: (p: number) => void): Promise<void> {
  const dir = `${FileSystem.cacheDirectory}updates/`;
  await FileSystem.deleteAsync(dir, { idempotent: true });
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const file = `${dir}tracking-admin-${upd.build}.apk`;
  const dl = FileSystem.createDownloadResumable(upd.url, file, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  const done = await dl.downloadAsync();
  const size = done ? ((await FileSystem.getInfoAsync(done.uri)) as { size?: number }).size ?? 0 : 0;
  if (!done || done.status !== 200 || size < 1_000_000) throw new Error('The download did not finish.');
  onProgress(1);
  const uri = await FileSystem.getContentUriAsync(done.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: 'application/vnd.android.package-archive',
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION, so the installer can read the file.
  });
}
