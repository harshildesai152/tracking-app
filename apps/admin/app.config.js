// Tracking Admin: same build numbers, Firebase settings and signing key as Tracking App, but its own
// package name, so it installs next to the main app.
const base = require('./app.json').expo;

const build = Number.parseInt(process.env.APP_BUILD_NUMBER ?? '', 10);
const buildNumber = Number.isFinite(build) && build > 0 ? build : 1;

// The same FIREBASE_CONFIG secret as the main app (plain JSON or the block copied from the console).
function firebaseConfig() {
  const text = process.env.FIREBASE_CONFIG || '';
  if (!text.trim()) return null;
  const keys = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = {};
    const re = /["']?([A-Za-z]+)["']?\s*:\s*["']([^"']*)["']/g;
    let m;
    while ((m = re.exec(text))) raw[m[1]] = m[2];
  }
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const k of keys) if (typeof raw[k] === 'string' && raw[k].trim()) out[k] = raw[k].trim();
  return out.apiKey && out.databaseURL && out.projectId && out.appId ? out : null;
}

const signing = /^[a-z0-9-]{1,20}$/.test(process.env.SIGNING_LABEL || '') ? process.env.SIGNING_LABEL : 'test';

module.exports = {
  ...base,
  version: `0.2.${buildNumber}`,
  android: { ...base.android, versionCode: buildNumber },
  ios: { ...base.ios, buildNumber: String(buildNumber) },
  extra: { ...(base.extra ?? {}), buildNumber, signing, firebase: firebaseConfig() },
};
