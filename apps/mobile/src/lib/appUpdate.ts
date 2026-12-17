/**
 * In-app updates on Android. When the app opens (at most every 6 hours), it reads version.json from
 * the public releases repo, and offers a newer build. The APK downloads inside the app, then
 * Android's own installer opens. Nothing about the phone or the user is sent: it is one plain file
 * download from GitHub.
 */
import { decideUpdate, parseVersionInfo, shouldCheck, UPDATE_LATER_MS, versionUrl, type UpdateDecision, type VersionInfo } from '@tracking/core';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

/** The public repo that holds only the built app files. The code stays in the private repo. */
export const UPDATE_REPO = 'harshildesai152/tracking-app-releases';

const extra = (Constants.expoConfig?.extra ?? {}) as { buildNumber?: number; signing?: string };
export const currentApp = { build: extra.buildNumber ?? 1, signing: extra.signing ?? 'test' };

export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'installing' | 'error';

export interface UpdateState {
  info: VersionInfo | null;
  decision: UpdateDecision;
  /** The prompt is showing. */
  open: boolean;
  status: UpdateStatus;
  /** 0 to 1 while downloading. */
  progress: number;
  error: string | null;
  /** The last manual check found nothing newer. */
  upToDate: boolean;
}

const LAST_CHECK = 'appUpdate.lastCheck';
const LATER = 'appUpdate.later';

let state: UpdateState = { info: null, decision: { kind: 'none', required: false }, open: false, status: 'idle', progress: 0, error: null, upToDate: false };
const listeners = new Set<() => void>();
function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export const appUpdate = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get snapshot() {
    return state;
  },

  /** Looks for an update. `manual` checks now and shows the result even when it was put off with Later. */
  async check(manual = false): Promise<void> {
    if (Platform.OS !== 'android' || state.status === 'checking' || state.status === 'downloading') return;
    const now = Date.now();
    if (!manual) {
      const last = Number((await Storage.getItem(LAST_CHECK).catch(() => null)) ?? NaN);
      if (!shouldCheck(Number.isFinite(last) ? last : null, now)) return;
    }
    set({ status: 'checking', error: null, upToDate: false });
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15_000);
      const res = await fetch(versionUrl(UPDATE_REPO), { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } }).finally(() => clearTimeout(timer));
      await Storage.setItem(LAST_CHECK, String(now)).catch(() => {});
      if (!res.ok) {
        // No releases yet (404) is not an error worth showing on an automatic check.
        set({ status: 'idle', upToDate: manual && res.status === 404, error: manual && res.status !== 404 ? 'Could not reach the update server.' : null });
        return;
      }
      const info = parseVersionInfo(await res.json(), UPDATE_REPO);
      const decision = decideUpdate(info, currentApp);
      if (decision.kind === 'none' || !info) {
        set({ status: 'idle', info, decision, upToDate: manual });
        return;
      }
      if (!manual && !decision.required) {
        const later = JSON.parse((await Storage.getItem(LATER).catch(() => null)) ?? 'null') as { build: number; at: number } | null;
        if (later && later.build === info.build && now - later.at < UPDATE_LATER_MS) {
          set({ status: 'idle', info, decision });
          return;
        }
      }
      set({ status: 'idle', info, decision, open: true });
    } catch {
      set({ status: 'idle', error: manual ? 'Could not check for updates. Check your internet connection.' : null });
    }
  },

  /** Closes the prompt. A required update cannot be put off. */
  later() {
    if (state.decision.required || state.status === 'downloading') return;
    if (state.info) void Storage.setItem(LATER, JSON.stringify({ build: state.info.build, at: Date.now() })).catch(() => {});
    set({ open: false, error: null });
  },

  /** Downloads the APK and opens Android's installer. */
  async install(): Promise<void> {
    const info = state.info;
    if (!info || Platform.OS !== 'android' || state.status === 'downloading') return;
    set({ status: 'downloading', progress: 0, error: null });
    try {
      const dir = `${FileSystem.cacheDirectory}updates/`;
      await FileSystem.deleteAsync(dir, { idempotent: true });
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const file = `${dir}tracking-app-${info.build}.apk`;
      const dl = FileSystem.createDownloadResumable(info.apk, file, {}, (p) => {
        if (p.totalBytesExpectedToWrite > 0) set({ progress: p.totalBytesWritten / p.totalBytesExpectedToWrite });
      });
      const done = await dl.downloadAsync();
      const size = done ? ((await FileSystem.getInfoAsync(done.uri)) as { size?: number }).size ?? 0 : 0;
      if (!done || done.status !== 200 || size < 1_000_000) throw new Error('The download did not finish.');
      set({ status: 'installing', progress: 1 });
      const uri = await FileSystem.getContentUriAsync(done.uri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: uri,
        type: 'application/vnd.android.package-archive',
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION, so the installer can read the file.
      });
      set({ status: 'idle' });
    } catch (e) {
      set({ status: 'error', error: (e as Error).message || 'The update could not be downloaded.' });
    }
  },

  /** Opens the releases page in the browser, for the one-time reinstall. */
  releasesPage(): string {
    return `https://github.com/${UPDATE_REPO}/releases/latest`;
  },
};
