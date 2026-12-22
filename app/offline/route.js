import { offlineHtml } from '@/lib/offlinePage';

// /offline: the page the service worker (public/sw.js) caches and shows
// when there's no network. A route rather than a page, so it isn't wrapped
// in the root layout: that reads the session and needs the /_next files,
// neither of which a cached copy can have. The middleware lets it through
// before any gate or database read.
export function GET() {
  return new Response(offlineHtml(), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Robots-Tag': 'noindex'
    }
  });
}
