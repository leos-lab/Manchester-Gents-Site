// Manchester Gents — iOS & Android (Expo SDK 58, built with the iOS 27 SDK).
// Set EXPO_PUBLIC_API_URL / EXPO_PUBLIC_CHAT_URL in .env (see .env.example).
const fs = require('fs');
const { AndroidConfig, withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

// expo-location's `locationFullAccuracyPermission: false` only stops adding
// its "Allow $(PRODUCT_NAME)…" full-accuracy purpose string; this also drops
// one left in an existing ios/ folder from an earlier prebuild.
const withoutFullAccuracyPurpose = (config) =>
  withInfoPlist(config, (mod) => {
    delete mod.modResults.NSLocationTemporaryUsageDescriptionDictionary;
    return mod;
  });

// APP_VARIANT: "development" (local dev client), "uat" (TestFlight / Play
// testing, talks to uat.manchestergents.com) or unset for the store app. Each
// installs side by side under its own bundle id; all are called MCR Gents, and
// the dev and UAT builds have a DEV / UAT badge on their icons.
const VARIANT = process.env.APP_VARIANT;
const IS_DEV = VARIANT === 'development';
const IS_UAT = VARIANT === 'uat';
const ICON_SUFFIX = IS_DEV ? '-dev' : IS_UAT ? '-uat' : '';
const BUNDLE_ID = IS_DEV ? 'com.manchestergents.app.dev' : IS_UAT ? 'com.manchestergents.app.uat' : 'com.manchestergents.app';
// Over-the-air JS updates (docs/ota-updates.md): one self-hosted server for
// all builds; each build asks for its own channel. OTA_URL overrides the
// server (e.g. a local copy while testing).
const UPDATES_CHANNEL = IS_DEV ? 'development' : IS_UAT ? 'uat' : 'production';
const UPDATES_URL = process.env.OTA_URL || 'https://updates.manchestergents.com/manifest';
// The site's addresses whose links in our emails open this build: /verify-email
// and everything under /go/ (app/+native-intent.js; the website's side is
// lib/appLinks.js and lib/emailLinks.js).
const LINK_HOSTS = IS_DEV ? ['dev.manchestergents.com'] : IS_UAT ? ['uat.manchestergents.com'] : ['www.manchestergents.com', 'manchestergents.com'];
// Android push needs Firebase's google-services.json (download from Firebase).
const GOOGLE_SERVICES = process.env.GOOGLE_SERVICES_JSON || './google-services.json';

// Android's two notification icons. The small one can only be a plain white
// shape: ours is the logo, with a badge on DEV and UAT (drawn by
// scripts/make-notification-icons.mjs). The large one is the real app icon, in
// colour. Done here rather than through the expo-notifications plugin's `icon`
// and `largeIcon`, which count towards the fingerprint on iPhone too: builds
// already on testers' phones would get no more updates. For the same reason it
// wraps the config below and isn't in `plugins`. The step added first runs last,
// so it has the final say over what expo-notifications writes.
const withNotificationIcons = (config) => {
  const icons = require('expo-notifications/plugin/build/withNotificationsAndroid');
  const { addMetaDataItemToMainApplication, getMainApplicationOrThrow } = AndroidConfig.Manifest;
  const withFiles = icons.withNotificationIcons(config, {
    icon: `./assets/images/notification-icon${ICON_SUFFIX}.png`,
    largeIcon: `./assets/images/icon${ICON_SUFFIX}.png`
  });
  return withAndroidManifest(withFiles, (mod) => {
    addMetaDataItemToMainApplication(
      getMainApplicationOrThrow(mod.modResults),
      'expo.modules.notifications.large_notification_icon',
      icons.NOTIFICATION_LARGE_ICON_RESOURCE,
      'resource'
    );
    return mod;
  });
};

// The photo library's permission text (Info.plist and the image picker plugin).
const PHOTOS_PERMISSION = 'Choose photos to send in chats, share to event galleries, use as your profile picture or send as your reference photo when joining.';

// One entry of the privacy manifest's NSPrivacyCollectedDataTypes.
const PURPOSE_APP = 'NSPrivacyCollectedDataTypePurposeAppFunctionality';
const PURPOSE_MARKETING = 'NSPrivacyCollectedDataTypePurposeDeveloperAdvertising';
const PURPOSE_ANALYTICS = 'NSPrivacyCollectedDataTypePurposeAnalytics';
const collected = (type, purposes = [PURPOSE_APP], linked = true) => ({
  NSPrivacyCollectedDataType: type,
  NSPrivacyCollectedDataTypeLinked: linked,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: purposes
});

const appConfig = ({ config }) => ({
  ...config,
  name: 'MCR Gents', // short enough not to truncate on the home screen
  slug: 'manchester-gents',
  owner: 'leos-lab',
  // Development and UAT builds also answer mcrgents.dev:// and mcrgents.uat://,
  // so links meant for them (scripts/sim-sign-in.sh, "Open the app" on that
  // copy of the website: lib/emailCheck.js) reach them even with another build
  // installed.
  scheme: IS_DEV ? ['mcrgents', 'mcrgents.dev'] : IS_UAT ? ['mcrgents', 'mcrgents.uat'] : 'mcrgents',
  version: '1.0.1',
  orientation: 'default', // iOS 27 apps are resizable; layouts adapt (incl. iPhone Duo)
  icon: `./assets/images/icon${ICON_SUFFIX}.png`,
  userInterfaceStyle: 'dark',
  backgroundColor: '#1c2837',
  newArchEnabled: true,
  // An update only reaches builds with exactly the same native code.
  runtimeVersion: { policy: 'fingerprint' },
  // Checked on every launch, downloaded in the background and used from the
  // next cold start. Updates are signed (scripts/ota/publish.mjs) and the app
  // only runs ones that match this certificate.
  updates: {
    url: UPDATES_URL,
    enabled: true,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
    codeSigningCertificate: './certs/ota-certificate.pem',
    codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
    requestHeaders: { 'expo-channel-name': UPDATES_CHANNEL }
  },
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    appleTeamId: process.env.APPLE_TEAM_ID || 'MS98FXR8TX',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      LSApplicationQueriesSchemes: ['instagram'],
      // The expo-image-picker plugin's photosPermission below sets the same key
      // and wins at prebuild, so keep the two in step.
      NSPhotoLibraryUsageDescription: PHOTOS_PERMISSION,
      NSCameraUsageDescription: 'Take photos to send in chats or use as your profile picture.',
      NSPhotoLibraryAddUsageDescription: 'Save event and chat photos to your library.',
      NSCalendarsWriteOnlyAccessUsageDescription: 'Add Manchester Gents events to your calendar.'
    },
    // Report alerts to admins are sent as Time Sensitive, so they get through
    // Focus (lib/expoPush.js on the website, chat-server/src/push.js).
    entitlements: { 'com.apple.developer.usernotifications.time-sensitive': true },
    associatedDomains: LINK_HOSTS.map((host) => `applinks:${host}`),
    // The privacy manifest's collected data, matching the App Store privacy
    // label (documentation/STORE-RECORDS.md, 2.6): all linked to the member's
    // account but the update server's random number, none used for tracking.
    // Analytics is src/lib/appStats.js and the update server's checks.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        collected('NSPrivacyCollectedDataTypeName'),
        collected('NSPrivacyCollectedDataTypeEmailAddress', [PURPOSE_APP, PURPOSE_MARKETING]),
        collected('NSPrivacyCollectedDataTypePhoneNumber'),
        collected('NSPrivacyCollectedDataTypeOtherUserContactInfo'),
        collected('NSPrivacyCollectedDataTypePhotosorVideos'),
        collected('NSPrivacyCollectedDataTypeEmailsOrTextMessages'),
        collected('NSPrivacyCollectedDataTypeOtherUserContent'),
        collected('NSPrivacyCollectedDataTypePreciseLocation'),
        collected('NSPrivacyCollectedDataTypeUserID', [PURPOSE_APP, PURPOSE_ANALYTICS]),
        collected('NSPrivacyCollectedDataTypeProductInteraction', [PURPOSE_ANALYTICS]),
        collected('NSPrivacyCollectedDataTypeOtherDiagnosticData', [PURPOSE_ANALYTICS]),
        collected('NSPrivacyCollectedDataTypeDeviceID', [PURPOSE_ANALYTICS], false)
      ]
    }
  },
  android: {
    package: BUNDLE_ID,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: LINK_HOSTS.flatMap((host) => [
          { scheme: 'https', host, path: '/verify-email' },
          { scheme: 'https', host, pathPrefix: '/go/' }
        ]),
        category: ['BROWSABLE', 'DEFAULT']
      }
    ],
    adaptiveIcon: {
      foregroundImage: `./assets/images/adaptive-icon${ICON_SUFFIX}.png`,
      backgroundColor: '#1c2837'
    },
    // Requested by libraries but unused: the photo picker needs no media
    // permission, saving photos is write-only, calendar events go through the
    // system sheet, and there's no audio.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.READ_EXTERNAL_STORAGE',
      // WRITE_EXTERNAL_STORAGE stays: Android 7–9 need it to save photos (minSdk 24).
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
      'android.permission.SYSTEM_ALERT_WINDOW'
    ],
    ...(fs.existsSync(GOOGLE_SERVICES) ? { googleServicesFile: GOOGLE_SERVICES } : {})
  },
  plugins: [
    'expo-router',
    'expo-status-bar',
    'expo-image',
    'expo-web-browser',
    // Face ID isn't used (no requireAuthentication, no LocalAuthentication).
    ['expo-secure-store', { faceIDPermission: false }],
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 160,
        backgroundColor: '#1c2837'
      }
    ],
    ['expo-font', { fonts: ['./assets/fonts/Thelorin.otf'] }],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: '#ffd460',
        defaultChannel: 'chat'
      }
    ],
    // Permission strings: only what the app uses (compliance review, B4).
    // Check with `npx expo config --type introspect` after changing plugins.
    [
      'expo-image-picker',
      {
        photosPermission: PHOTOS_PERMISSION,
        cameraPermission: 'Take photos to send in chats or use as your profile picture.',
        microphonePermission: false
      }
    ],
    // createEventInCalendarAsync uses the system sheet; no reminders.
    ['expo-calendar', { calendarPermission: 'Add Manchester Gents events to your calendar.', remindersPermission: false }],
    [
      'expo-location',
      {
        locationWhenInUsePermission: 'Share where you are with a member you’re messaging.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
        // expo-location adds NSMotionUsageDescription (motion activity) and a
        // full-accuracy purpose string by default; the app uses neither.
        motionUsagePermission: false,
        locationFullAccuracyPermission: false
      }
    ],
    withoutFullAccuracyPurpose,
    ['expo-media-library', { savePhotosPermission: 'Save event and chat photos to your library.', isAccessMediaLocationEnabled: false }],
    // React Native is patched (patches/react-native+*.patch: the keyboard Done
    // bar no longer reloads the keyboard on every keystroke), so iOS compiles it
    // from source instead of using the prebuilt copy.
    ['expo-build-properties', { ios: { buildReactNativeFromSource: true } }]
  ],
  experiments: {
    typedRoutes: false
  },
  extra: {
    // 'development' turns on developer-only screens (app/duo-preview).
    variant: VARIANT || 'production',
    // The store app talks to www directly: manchestergents.com redirects there,
    // and a redirect can drop the Authorization header.
    apiUrl: process.env.EXPO_PUBLIC_API_URL || `https://${IS_DEV ? 'dev.' : IS_UAT ? 'uat.' : 'www.'}manchestergents.com`,
    chatUrl:
      process.env.EXPO_PUBLIC_CHAT_URL ||
      (IS_DEV ? 'wss://chat-dev.manchestergents.com/ws' : IS_UAT ? 'wss://chat-uat.manchestergents.com/ws' : 'wss://chat.manchestergents.com/ws'),
    // Not secret; in the config because EAS cloud builds don't see .env files.
    eas: { projectId: process.env.EAS_PROJECT_ID || 'b34f34bb-c8af-4766-8f07-67df426d305e' }
  }
});

module.exports = (context) => withNotificationIcons(appConfig(context));
