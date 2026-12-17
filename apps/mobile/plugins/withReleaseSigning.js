// Signs release builds with the app's own key when CI provides one, so nobody else can make an
// update that installs over the app. CI sets ANDROID_KEYSTORE_FILE and ANDROID_KEY_PASSWORD; the
// password is a GitHub secret and never appears in the code or the logs. Without them (local
// builds, or before the key is set up) release builds keep the default test key, as before.
const { withAppBuildGradle } = require('expo/config-plugins');

const BLOCK = `
        release {
            if (System.getenv('ANDROID_KEYSTORE_FILE')) {
                storeFile file(System.getenv('ANDROID_KEYSTORE_FILE'))
                storePassword System.getenv('ANDROID_KEY_PASSWORD')
                keyAlias System.getenv('ANDROID_KEY_ALIAS') ?: 'tracking'
                keyPassword System.getenv('ANDROID_KEY_PASSWORD')
                storeType 'PKCS12'
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes("System.getenv('ANDROID_KEYSTORE_FILE')")) return cfg;
    // Add a release signing config next to the debug one.
    g = g.replace(/signingConfigs\s*\{/, (m) => `${m}${BLOCK}`);
    // In the release build type, use it when the key is there.
    g = g.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      "$1signingConfig System.getenv('ANDROID_KEYSTORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
    cfg.modResults.contents = g;
    return cfg;
  });
};
