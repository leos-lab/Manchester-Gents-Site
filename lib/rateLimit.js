// Per-IP rate limits on the open routes (Phase 3), using Cloudflare Workers'
// Rate Limiting bindings (`ratelimits` in wrangler.jsonc). Each binding
// counts per minute and per Cloudflare location, so a few extra requests can
// get through; it's there to stop floods and password guessing, not to count
// exactly. Off on Node (next dev / next start) and if the binding is missing.
import { getCloudflareContext } from '@opennextjs/cloudflare';

const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

// The caller's address, as Cloudflare gives it.
export const clientIp = (request) => request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for');

// limiter: RL_UPLOAD | RL_SIGNUP | RL_RESET | RL_LOGIN | RL_LOGIN_IP | RL_VISIT. `scope`
// narrows the key further, e.g. the account being signed in to. With
// { perIp: false } the key is the scope alone (e.g. one account, any network).
export async function isRateLimited(request, limiter, scope = '', { perIp = true } = {}) {
  if (!onWorkers) return false;
  try {
    const binding = getCloudflareContext().env[limiter];
    if (!binding) return false;
    const ip = clientIp(request) || 'unknown';
    const key = perIp ? `${limiter}:${ip}:${scope}` : `${limiter}:only:${scope}`;
    const { success } = await binding.limit({ key });
    return !success;
  } catch (error) {
    console.error('Rate limit check failed', error);
    return false;
  }
}

export function tooManyRequests() {
  return Response.json(
    { error: 'Too many attempts. Please wait a minute and try again.' },
    { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } }
  );
}
