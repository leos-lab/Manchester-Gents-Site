// The browsers' own push services: the only hosts the chat server sends web
// push to (src/webPush.js). The endpoint comes from a member's browser, so
// nothing else is ever sent to (a member's own server, an address on the
// home network). The website refuses the same list when a browser subscribes
// (lib/webPushRules.js). No dependencies, so the website's tests import this
// file and check the two lists match.
const PUSH_SERVICE_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];

export function isPushServiceEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
