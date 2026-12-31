import { describe, expect, it } from 'vitest';
import {
  decideUpdate,
  parseVersionInfo,
  shouldCheck,
  UPDATE_CHECK_EVERY_MS,
  versionUrl,
} from '../src/appUpdate';

const REPO = 'owner/tracking-app-releases';
const good = {
  build: 70,
  version: '0.2.70',
  apk: 'https://github.com/owner/tracking-app-releases/releases/download/build-70/tracking-app.apk',
  signing: 'release-1',
  minBuild: 0,
  title: 'Group ride fixes',
  notes: ['One', 'Two'],
};

describe('app update', () => {
  it('reads a good version file', () => {
    const v = parseVersionInfo(good, REPO)!;
    expect(v.build).toBe(70);
    expect(v.notes).toEqual(['One', 'Two']);
    expect(versionUrl(REPO)).toBe(
      'https://github.com/owner/tracking-app-releases/releases/latest/download/version.json',
    );
  });

  it('refuses an APK address off the releases repo or for another build', () => {
    expect(parseVersionInfo({ ...good, apk: 'https://evil.example/app.apk' }, REPO)).toBeNull();
    expect(
      parseVersionInfo({ ...good, apk: good.apk.replace('build-70', 'build-69') }, REPO),
    ).toBeNull();
    expect(
      parseVersionInfo({ ...good, apk: good.apk.replace('owner', 'someone') }, REPO),
    ).toBeNull();
  });

  it('refuses malformed files', () => {
    expect(parseVersionInfo(null, REPO)).toBeNull();
    expect(parseVersionInfo({ ...good, build: '70' }, REPO)).toBeNull();
    expect(parseVersionInfo({ ...good, build: 1.5 }, REPO)).toBeNull();
  });

  it('offers a newer build only', () => {
    const v = parseVersionInfo(good, REPO);
    expect(decideUpdate(v, { build: 70, signing: 'release-1' }).kind).toBe('none');
    expect(decideUpdate(v, { build: 71, signing: 'release-1' }).kind).toBe('none');
    expect(decideUpdate(v, { build: 69, signing: 'release-1' })).toEqual({
      kind: 'update',
      required: false,
    });
  });

  it('says reinstall when the signing key changed', () => {
    expect(decideUpdate(parseVersionInfo(good, REPO), { build: 64, signing: 'test' }).kind).toBe(
      'reinstall',
    );
  });

  it('makes the update required under the minimum build', () => {
    expect(
      decideUpdate(parseVersionInfo({ ...good, minBuild: 68 }, REPO), {
        build: 67,
        signing: 'release-1',
      }).required,
    ).toBe(true);
    expect(
      decideUpdate(parseVersionInfo({ ...good, minBuild: 68 }, REPO), {
        build: 68,
        signing: 'release-1',
      }).required,
    ).toBe(false);
  });

  it('checks at most every 6 hours', () => {
    expect(shouldCheck(null, 1000)).toBe(true);
    expect(shouldCheck(1000, 1000 + UPDATE_CHECK_EVERY_MS - 1)).toBe(false);
    expect(shouldCheck(1000, 1000 + UPDATE_CHECK_EVERY_MS)).toBe(true);
    expect(shouldCheck(5000, 1000)).toBe(true);
  });
});

import { releaseApiUrl, versionFromRelease } from '../src/appUpdate';

describe('app update from the GitHub release answer', () => {
  const repo = 'me/tracking-app-releases';
  it('reads the build from the tag and the notes from the body', () => {
    const info = versionFromRelease(
      {
        tag_name: 'build-105',
        name: 'Today fixed',
        body: '- One\n- Two\n',
        assets: [{ name: 'tracking-app.apk' }, { name: 'version.json' }],
      },
      repo,
      'test',
    );
    expect(info?.build).toBe(105);
    expect(info?.apk).toBe(
      'https://github.com/me/tracking-app-releases/releases/download/build-105/tracking-app.apk',
    );
    expect(info?.title).toBe('Today fixed');
    expect(info?.notes).toEqual(['One', 'Two']);
    expect(info?.signing).toBe('test');
  });
  it('refuses a release without the app file or with an odd tag', () => {
    expect(versionFromRelease({ tag_name: 'build-105', assets: [] }, repo, 'test')).toBeNull();
    expect(
      versionFromRelease(
        { tag_name: 'signing-key', assets: [{ name: 'tracking-app.apk' }] },
        repo,
        'test',
      ),
    ).toBeNull();
    expect(versionFromRelease(null, repo, 'test')).toBeNull();
  });
  it('asks the API for the newest release', () => {
    expect(releaseApiUrl(repo)).toBe(
      'https://api.github.com/repos/me/tracking-app-releases/releases/latest',
    );
  });
});
