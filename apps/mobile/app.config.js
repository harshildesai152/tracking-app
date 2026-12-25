// Gives every build its own version, so the phone installs it as an update and Settings shows
// which build is running. CI sets APP_BUILD_NUMBER to the build number; local builds use 1.
const base = require('./app.json').expo;
const fs = require('node:fs');
const path = require('node:path');

// Build 102: the Firebase file for Android notifications. CI writes it from the GOOGLE_SERVICES_JSON
// secret; builds without it work as before, only group notifications can't reach this phone.
const googleServices = fs.existsSync(path.join(__dirname, 'google-services.json')) ? { googleServicesFile: './google-services.json' } : {};

const build = Number.parseInt(process.env.APP_BUILD_NUMBER ?? '', 10);
const buildNumber = Number.isFinite(build) && build > 0 ? build : 1;

// Firebase web settings for live group rides. CI passes them from the FIREBASE_CONFIG
// repository secret (the JSON from the Firebase console). Builds without it simply have
// group rides switched off. Only these keys are kept.
// FIREBASE_CONFIG may be plain JSON or the config block copied straight from
// the Firebase console (const firebaseConfig = { apiKey: "...", ... };).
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

// Which key signed this build ('test' or 'release-1'), so the update check can tell when an update
// needs a one-time reinstall because the key changed.
const signing = /^[a-z0-9-]{1,20}$/.test(process.env.SIGNING_LABEL || '') ? process.env.SIGNING_LABEL : 'test';

module.exports = {
  ...base,
  version: `0.2.${buildNumber}`,
  android: { ...base.android, versionCode: buildNumber, ...googleServices },
  ios: { ...base.ios, buildNumber: String(buildNumber) },
  extra: { ...(base.extra ?? {}), buildNumber, signing, firebase: firebaseConfig() },
};
