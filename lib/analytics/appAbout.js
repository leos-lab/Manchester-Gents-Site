// What the app says about itself with each request: iPhone or Android, its iOS or
// Android version and its own version. Nothing else about the phone is read, and
// the headers themselves are never kept.
//
// X-MG-App: "ios 27.2; 1.0.0 (5)", "android 16; 1.0.0 (5)", or "off" when the
// member has switched the versions off. Anyone can send anything, so only what
// has exactly the right shape counts. Copies of the app from before it have only
// the User-Agent of the phone's own networking, which tells the two apart:
// "okhttp/4.9.2" on Android, "<app>/5 CFNetwork/… Darwin/…" on an iPhone.
const PLATFORMS = { ios: ['IPHONE_APP', 'iOS'], android: ['ANDROID_APP', 'Android'] };
const LONGEST = 64;
const SAID = /^(ios|android)(?: ([^;]*))?(?:; ?(.*))?$/;
const OS_VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/;
const APP_VERSION = /^\d+(\.\d+){0,2} \(\d{1,9}\)$/;

function kindFrom(userAgent) {
  const android = userAgent.startsWith('okhttp/');
  const iphone = userAgent.includes('CFNetwork/') && userAgent.includes('Darwin/');
  if (android === iphone) return 'APP'; // neither, or both
  return android ? 'ANDROID_APP' : 'IPHONE_APP';
}

// { kind, osVersion, appVersion, off }: a version that isn't known is null, and a
// kind that can't be told is APP.
export function appAbout(headers) {
  const header = headers.get('x-mg-app') || '';
  const said = header.length <= LONGEST ? SAID.exec(header) : null;
  if (!said) return { kind: kindFrom(headers.get('user-agent') || ''), osVersion: null, appVersion: null, off: header === 'off' };
  const [, platform, osVersion = '', appVersion = ''] = said;
  const [kind, os] = PLATFORMS[platform];
  return {
    kind,
    osVersion: OS_VERSION.test(osVersion) ? `${os} ${osVersion}` : null,
    appVersion: APP_VERSION.test(appVersion) ? appVersion : null,
    off: false
  };
}
