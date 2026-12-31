/**
 * In-app updates on Android. When the app opens (at most every 6 hours), it reads version.json from
 * the public releases repo, and offers a newer build. The APK downloads inside the app, then
 * Android's own installer opens. Nothing about the phone or the user is sent: it is one plain file
 * download from GitHub.
 */
import {
  decideUpdate,
  parseVersionInfo,
  releaseApiUrl,
  shouldCheck,
  UPDATE_LATER_MS,
  type UpdateDecision,
  type VersionInfo,
  versionFromRelease,
  versionUrl,
} from '@tracking/core';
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
  /** Why the last check failed, so the page can offer the right way out. */
  errorKind: CheckFailure | null;
  /** When the last check reached GitHub, in ms, or null if not known yet. */
  checkedAt: number | null;
}

export type CheckFailure = 'timeout' | 'offline' | 'server' | 'unreadable';

const FAILURE_TEXT: Record<CheckFailure, string> = {
  timeout: 'GitHub took too long to answer. Try again, or switch between Wi-Fi and mobile data.',
  offline:
    "This phone couldn't reach GitHub. The internet may be off, or this network may block GitHub's download server. Try mobile data, or open the download page.",
  server:
    "GitHub didn't send the update file just now. Try again in a few minutes, or open the download page.",
  unreadable:
    "The update file couldn't be read. Try again in a few minutes, or open the download page.",
};

class CheckError extends Error {
  constructor(
    readonly kind: CheckFailure,
    readonly status = 0,
  ) {
    super(kind);
  }
}

/** One GET with a time limit. Network trouble and time-outs come back as a CheckError. */
async function getJson(
  url: string,
  ms: number,
  headers: Record<string, string>,
): Promise<{ status: number; body: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  let res: Response;
  try {
    res = await fetch(url, { signal: ctrl.signal, headers });
  } catch {
    throw new CheckError(ctrl.signal.aborted ? 'timeout' : 'offline');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) return { status: res.status, body: null };
  try {
    return { status: res.status, body: JSON.parse(await res.text()) };
  } catch {
    throw new CheckError('unreadable', res.status);
  }
}

/**
 * The newest build's info. First version.json from the newest release; if that host can't be
 * reached or answers oddly, GitHub's own API for the newest release. null means no release yet.
 */
async function fetchLatest(): Promise<VersionInfo | null> {
  let first: CheckError | null = null;
  try {
    const r = await getJson(versionUrl(UPDATE_REPO), 20_000, { 'Cache-Control': 'no-cache' });
    if (r.status === 404) return null;
    if (r.status === 200) {
      const info = parseVersionInfo(r.body, UPDATE_REPO);
      if (info) return info;
      first = new CheckError('unreadable');
    } else first = new CheckError('server', r.status);
  } catch (e) {
    first = e instanceof CheckError ? e : new CheckError('offline');
  }
  try {
    const r = await getJson(releaseApiUrl(UPDATE_REPO), 15_000, {
      Accept: 'application/vnd.github+json',
    });
    if (r.status === 404) return null;
    const info =
      r.status === 200 ? versionFromRelease(r.body, UPDATE_REPO, currentApp.signing) : null;
    if (info) return info;
  } catch {
    // Keep the first failure: it says the most about what went wrong.
  }
  throw first;
}

const LAST_CHECK = 'appUpdate.lastCheck';
const LATER = 'appUpdate.later';

let state: UpdateState = {
  info: null,
  decision: { kind: 'none', required: false },
  open: false,
  status: 'idle',
  progress: 0,
  error: null,
  upToDate: false,
  errorKind: null,
  checkedAt: null,
};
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
    if (Platform.OS !== 'android' || state.status === 'checking' || state.status === 'downloading')
      return;
    const now = Date.now();
    if (!manual) {
      const last = Number((await Storage.getItem(LAST_CHECK).catch(() => null)) ?? NaN);
      if (!shouldCheck(Number.isFinite(last) ? last : null, now)) return;
    }
    set({ status: 'checking', error: null, errorKind: null, upToDate: false });
    try {
      const info = await fetchLatest();
      await Storage.setItem(LAST_CHECK, String(now)).catch(() => {});
      const decision = decideUpdate(info, currentApp);
      if (decision.kind === 'none' || !info) {
        set({ status: 'idle', info, decision, upToDate: manual, checkedAt: now });
        return;
      }
      if (!manual && !decision.required) {
        const later = JSON.parse((await Storage.getItem(LATER).catch(() => null)) ?? 'null') as {
          build: number;
          at: number;
        } | null;
        if (later && later.build === info.build && now - later.at < UPDATE_LATER_MS) {
          set({ status: 'idle', info, decision, checkedAt: now });
          return;
        }
      }
      set({ status: 'idle', info, decision, open: true, checkedAt: now });
    } catch (e) {
      const kind: CheckFailure = e instanceof CheckError ? e.kind : 'offline';
      set({
        status: 'idle',
        error: manual ? FAILURE_TEXT[kind] : null,
        errorKind: manual ? kind : null,
      });
    }
  },

  /** Reads when the last check reached GitHub, for the App updates page. */
  async loadCheckedAt(): Promise<void> {
    if (state.checkedAt) return;
    const last = Number((await Storage.getItem(LAST_CHECK).catch(() => null)) ?? NaN);
    if (Number.isFinite(last) && last > 0) set({ checkedAt: last });
  },

  /** Closes the prompt. A required update cannot be put off. */
  later() {
    if (state.decision.required || state.status === 'downloading') return;
    if (state.info)
      void Storage.setItem(
        LATER,
        JSON.stringify({ build: state.info.build, at: Date.now() }),
      ).catch(() => {});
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
        if (p.totalBytesExpectedToWrite > 0)
          set({ progress: p.totalBytesWritten / p.totalBytesExpectedToWrite });
      });
      const done = await dl.downloadAsync();
      const size = done
        ? (((await FileSystem.getInfoAsync(done.uri)) as { size?: number }).size ?? 0)
        : 0;
      if (!done || done.status !== 200 || size < 1_000_000)
        throw new Error('The download did not finish.');
      set({ status: 'installing', progress: 1 });
      const uri = await FileSystem.getContentUriAsync(done.uri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: uri,
        type: 'application/vnd.android.package-archive',
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION, so the installer can read the file.
      });
      set({ status: 'idle' });
    } catch (e) {
      set({
        status: 'error',
        error: (e as Error).message || 'The update could not be downloaded.',
      });
    }
  },

  /** Opens the releases page in the browser, for the one-time reinstall. */
  releasesPage(): string {
    return `https://github.com/${UPDATE_REPO}/releases/latest`;
  },
};
