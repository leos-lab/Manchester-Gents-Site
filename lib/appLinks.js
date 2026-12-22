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
    // Google Play, Test and release, App integrity, App signing key certificate.
    certificates: []
  },
  uat: {
    id: 'com.manchestergents.app.uat',
    // The same place, for the UAT app.
    certificates: []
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
