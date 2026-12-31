/**
 * In-app updates: reads the small version.json that each build publishes next to its APK, and
 * decides whether to offer it. The APK address must be on the app's own public releases repo, so a
 * changed file cannot send the phone somewhere else. Android itself refuses an APK signed with
 * another key, which is the second lock.
 */

export interface VersionInfo {
  build: number;
  version: string;
  apk: string;
  signing: string;
  minBuild: number;
  title: string;
  notes: string[];
}

export interface CurrentApp {
  build: number;
  signing: string;
}

export type UpdateKind = 'none' | 'update' | 'reinstall';

export interface UpdateDecision {
  kind: UpdateKind;
  /** The running build is older than the minimum, so Later is not offered. */
  required: boolean;
}

/** How often the app looks for an update on its own. */
export const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
/** After Later, the same build is not offered again for this long. */
export const UPDATE_LATER_MS = 24 * 60 * 60 * 1000;

const SAFE_TEXT = (v: unknown, max: number): string | null =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f]/g, ' ')
        .trim()
        .slice(0, max)
    : null;

/** The address version.json is read from, for a releases repo such as "owner/tracking-app-releases". */
export function versionUrl(repo: string): string {
  return `https://github.com/${repo}/releases/latest/download/version.json`;
}

/** Checks a version.json. Anything malformed, or an APK address off the releases repo, gives null. */
export function parseVersionInfo(raw: unknown, repo: string): VersionInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const build = o.build;
  if (typeof build !== 'number' || !Number.isInteger(build) || build < 1 || build > 1_000_000)
    return null;
  const apk = typeof o.apk === 'string' ? o.apk : '';
  const expected = `https://github.com/${repo}/releases/download/build-${build}/tracking-app.apk`;
  if (apk !== expected) return null;
  const minBuild =
    typeof o.minBuild === 'number' && Number.isInteger(o.minBuild) && o.minBuild >= 0
      ? o.minBuild
      : 0;
  const signing = SAFE_TEXT(o.signing, 20);
  const notes = Array.isArray(o.notes)
    ? o.notes
        .map((n) => SAFE_TEXT(n, 200))
        .filter((n): n is string => !!n)
        .slice(0, 8)
    : [];
  return {
    build,
    version: SAFE_TEXT(o.version, 20) || `build ${build}`,
    apk,
    signing: signing && /^[a-z0-9-]+$/.test(signing) ? signing : 'test',
    minBuild,
    title: SAFE_TEXT(o.title, 80) || 'A new version',
    notes,
  };
}

/** Whether to offer the update, and whether it installs over the app or needs a reinstall. */
export function decideUpdate(info: VersionInfo | null, app: CurrentApp): UpdateDecision {
  if (!info || info.build <= app.build) return { kind: 'none', required: false };
  const required = app.build < info.minBuild;
  return { kind: info.signing === app.signing ? 'update' : 'reinstall', required };
}

/** True when the app should look for an update now. */
export function shouldCheck(lastCheck: number | null, now: number): boolean {
  return lastCheck == null || !(now - lastCheck < UPDATE_CHECK_EVERY_MS) || now < lastCheck;
}

/** GitHub's own API answer for the newest release: a second way to see the newest build when the
 * version.json download host can't be reached from the phone's network. */
export function releaseApiUrl(repo: string): string {
  return `https://api.github.com/repos/${repo}/releases/latest`;
}

/**
 * Turns GitHub's newest-release answer into the same checked info as version.json. The build comes
 * from the release tag (build-N) and the APK must be on that release, at the releases repo's own
 * address. The API doesn't carry the signing label, so the running app's is assumed.
 */
export function versionFromRelease(
  raw: unknown,
  repo: string,
  signing: string,
): VersionInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const m = typeof o.tag_name === 'string' ? /^build-(\d{1,7})$/.exec(o.tag_name) : null;
  if (!m) return null;
  const build = Number(m[1]);
  const assets = Array.isArray(o.assets) ? (o.assets as Array<Record<string, unknown>>) : [];
  if (!assets.some((a) => a && a.name === 'tracking-app.apk')) return null;
  const body = typeof o.body === 'string' ? o.body : '';
  const notes = body
    .split('\n')
    .map((l) => l.replace(/^\s*[-*•]\s*/, '').trim())
    .filter((l) => l && !l.startsWith('#'))
    .slice(0, 8);
  return parseVersionInfo(
    {
      build,
      version: `build ${build}`,
      apk: `https://github.com/${repo}/releases/download/build-${build}/tracking-app.apk`,
      signing,
      minBuild: 0,
      title: typeof o.name === 'string' ? o.name : undefined,
      notes,
    },
    repo,
  );
}
