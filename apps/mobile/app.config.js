// Gives every build its own version, so the phone installs it as an update and Settings shows
// which build is running. CI sets APP_BUILD_NUMBER to the build number; local builds use 1.
const base = require('./app.json').expo;

const build = Number.parseInt(process.env.APP_BUILD_NUMBER ?? '', 10);
const buildNumber = Number.isFinite(build) && build > 0 ? build : 1;

module.exports = {
  ...base,
  version: `0.2.${buildNumber}`,
  android: { ...base.android, versionCode: buildNumber },
  ios: { ...base.ios, buildNumber: String(buildNumber) },
  extra: { ...(base.extra ?? {}), buildNumber },
};
