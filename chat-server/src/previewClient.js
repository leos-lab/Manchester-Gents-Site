// Asks the website for a link's preview. The chat server never opens a
// member's link itself: only the website does, on its own host.
const TIMEOUT_MS = 8000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// WEBSITE_URL as an origin: https, or http only on this machine (tests and
// local development). Null for anything else, so the secret is never sent in
// the clear or to a URL with credentials in it.
export function parseWebsiteUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? ''));
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) return url.origin;
  return null;
}

// (url) => the website's preview ({ id, url, kind, title, … }) or null. Never
// throws: no answer, a non-200, bad JSON or a timeout are all null. The
// secret is never logged.
export function createPreviewClient({ websiteUrl, secret, fetch = globalThis.fetch, log = console, timeoutMs = TIMEOUT_MS }) {
  const endpoint = `${parseWebsiteUrl(websiteUrl)}/api/internal/link-preview`;
  return async function requestPreview(url) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ url }),
        // A redirect would carry the secret somewhere else.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status !== 200) {
        log.warn?.(`link preview: the website answered ${res.status}`);
        return null;
      }
      const preview = (await res.json())?.preview;
      return preview && typeof preview === 'object' && typeof preview.id === 'string' && preview.id ? preview : null;
    } catch (error) {
      log.warn?.(`link preview: no answer from the website (${error?.name || 'Error'})`);
      return null;
    }
  };
}
