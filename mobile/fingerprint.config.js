// What counts as "the same native code" for over-the-air updates
// (docs/ota-updates.md). Android's google-services.json is only on Expo's
// builders, so if it counted, an update published from the Mac would never
// match a store build, and Expo stops the build. It's read once, at build
// time, and an update can't change it.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  ignorePaths: ['google-services.json', '../../eas-environment-secrets/*']
};
