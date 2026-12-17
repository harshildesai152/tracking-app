// Expo's default Metro config already understands this pnpm workspace.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
