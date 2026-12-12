// Some Android phones (for example with "dark mode for all apps") invert the colours of apps on their own.
// The app has its own light and dark themes, so it opts out of that.
const { withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

module.exports = function withNoForceDark(config) {
  return withAndroidStyles(config, (cfg) => {
    cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:forceDarkAllowed',
      value: 'false',
      targetApi: '29',
    });
    return cfg;
  });
};
