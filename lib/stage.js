// Which copy of the site a host is. Only www.manchestergents.com and the bare
// domain are the live site; uat.* and the UAT Worker's workers.dev host are
// "uat"; everything else (dev.*, other workers.dev hosts, localhost) is "dev".
// Unknown hosts are never treated as prod, so the test copies' gates hold.
// No Next.js imports, so middleware can use it too.
const PROD_HOSTS = new Set(['www.manchestergents.com', 'manchestergents.com']);

export function stageFromHost(host) {
  const name = (host || '').split(':')[0].toLowerCase();
  if (PROD_HOSTS.has(name)) return 'prod';
  if (name.startsWith('uat.') || /^mg-site-uat\./.test(name)) return 'uat';
  return 'dev';
}

// The host a request came in on. Only the Host header: on Cloudflare it's the
// hostname the request was routed by, whereas x-forwarded-host is whatever
// the client sent (it once let dev's middleware think it was prod).
export function requestHost(headers) {
  return headers.get('host') || '';
}
