// Gives every build its own version, so the phone installs it as an update and Settings shows
// which build is running. CI sets APP_BUILD_NUMBER to the build number; local builds use 1.
const base = require('./app.json').expo;

const build = Number.parseInt(process.env.APP_BUILD_NUMBER ?? '', 10);
const buildNumber = Number.isFinite(build) && build > 0 ? build : 1;

// Firebase web settings for live group rides. CI passes them from the FIREBASE_CONFIG
// repository secret (the JSON from the Firebase console). Builds without it simply have
// group rides switched off. Only these keys are kept.
function firebaseConfig() {
  try {
    const raw = JSON.parse(process.env.FIREBASE_CONFIG || 'null');
    if (!raw || typeof raw !== 'object') return null;
    const keys = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
    const out = {};
    for (const k of keys) if (typeof raw[k] === 'string' && raw[k]) out[k] = raw[k];
    return out.apiKey && out.databaseURL && out.projectId && out.appId ? out : null;
  } catch {
    return null;
  }
}

module.exports = {
  ...base,
  version: `0.2.${buildNumber}`,
  android: { ...base.android, versionCode: buildNumber },
  ios: { ...base.ios, buildNumber: String(buildNumber) },
  extra: { ...(base.extra ?? {}), buildNumber, firebase: firebaseConfig() },
};
