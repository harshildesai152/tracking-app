/**
 * Tells the admin when a newer Admin app is out. It reads the same small version.json that each
 * build publishes for the main app, and offers the Admin app file from that same public release.
 */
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
