// The two files a phone reads to learn that the links in our emails may open
// the app instead of the browser: Apple's app-site-association and Android's
// assetlinks.json (app/.well-known). Each copy of the site names its own build
// of the app (mobile/app.config.js claims the same addresses), and only those
// links: every other page of the website stays in the browser.
const APPLE_TEAM = 'MS98FXR8TX';

// `certificates`: the SHA-256 fingerprints of the keys the Android build is
// signed with. Until one is listed, Android opens the website instead, as it
// did before.
const APPS = {
  prod: {
    id: 'com.manchestergents.app',
    // Google Play, Test and release, App integrity, App signing. Google signs
    // with more than one key and a phone may get any of them: its first key, the
    // current one, and the current one's post-quantum partner.
    certificates: [
      '89:62:DD:24:9C:76:85:8A:E1:AD:E7:B5:06:A4:40:6C:D2:58:15:4C:30:D4:7C:8B:46:16:4A:80:DE:42:FE:1C',
      'C6:F7:4F:64:F0:DD:C7:AF:F8:41:D2:6C:73:1F:D9:C5:66:87:7F:BE:46:AF:A7:C5:E5:E3:78:08:83:B8:D2:92',
      '2E:43:80:52:81:FF:3B:C2:21:2A:85:5F:EF:0A:4B:05:30:EF:ED:AC:AD:E8:62:08:4E:0C:DD:B3:6E:58:39:EC'
    ]
  },
  uat: {
    id: 'com.manchestergents.app.uat',
    // The same place and the same three kinds of key, for the UAT app.
    certificates: [
      'E7:EC:AF:0F:4C:F8:B1:5B:66:6D:4E:93:2B:EB:32:3F:7F:55:D0:14:CB:83:B9:9C:7D:A6:15:C0:63:AA:94:5C',
      'D4:B4:36:F3:EC:AD:A8:3D:BC:E0:50:CD:6A:B3:FF:E0:11:D8:F7:01:4D:00:8E:FB:34:93:8A:37:4A:A1:79:7C',
      'F6:2D:DB:7C:02:3F:84:09:5F:32:CA:AF:39:88:24:7F:C9:23:B2:CC:8D:D3:9B:5C:F9:68:33:4B:86:CC:32:1E'
    ]
  },
  dev: {
    id: 'com.manchestergents.app.dev',
    // The debug key every React Native project shares, so for this copy only.
    certificates: ['FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C']
  }
};

const appFor = (stage) => APPS[stage] || APPS.dev;

// /verify-email only with a token: without one it's the website's own "Check
// your email" page. /go/… is every other link in our emails (lib/emailLinks.js).
export function appleAppSiteAssociation(stage) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${APPLE_TEAM}.${appFor(stage).id}`],
          components: [
            { '/': '/verify-email', '?': { token: '?*' }, comment: 'Confirm your email' },
            { '/': '/go/*', comment: 'The other links in our emails' }
          ]
        }
      ]
    }
  };
}

export function assetLinks(stage) {
  const { id, certificates } = appFor(stage);
  if (!certificates.length) return [];
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: id, sha256_cert_fingerprints: certificates }
    }
  ];
}

// Both are plain JSON at an address with no redirect (Apple follows none).
export const linkFile = (body) => Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
