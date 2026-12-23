// mcr.gent and www.mcr.gent: the club's old short address. Sends every link to
// the same page on www.manchestergents.com. Deploy: npx wrangler deploy (from
// this folder).
const SITE = 'www.manchestergents.com';

export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = 'https:';
    url.host = SITE;
    url.port = '';
    // Permanent, but kept for an hour only, so it can still be changed.
    return new Response(null, { status: 301, headers: { Location: url.href, 'Cache-Control': 'public, max-age=3600' } });
  }
};
