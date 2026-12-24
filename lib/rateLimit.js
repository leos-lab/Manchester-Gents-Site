// Per-IP rate limits on the open routes (Phase 3), using Cloudflare Workers'
// Rate Limiting bindings (`ratelimits` in wrangler.jsonc). Each binding
// counts per minute and per Cloudflare location, so a few extra requests can
// get through; it's there to stop floods and password guessing, not to count
// exactly. Off on Node (next dev / next start) and if the binding is missing.
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { noteSecurity } from './securityCounts';

const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

// What being turned away counts as. Page visits aren't a sign of anything.
const BLOCKED = {
  RL_LOGIN: 'sign_in_blocked',
  RL_LOGIN_IP: 'sign_in_blocked',
  RL_SIGNUP: 'sign_up_blocked',
  RL_RESET: 'reset_blocked',
  RL_UPLOAD: 'upload_blocked'
};

// The caller's address, as Cloudflare gives it.
export const clientIp = (request) => request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for');

// An IPv6 sender has a whole /64 to pick addresses from, so theirs is the first
// half; an IPv4 address is itself.
export function networkOf(ip) {
  if (!ip.includes(':')) return ip;
  const address = ip.split('%')[0].toLowerCase();
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1); // ::ffff:203.0.113.7
  const [left, right] = address.split('::').map((half) => (half ? half.split(':') : []));
  const groups = right ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

// limiter: RL_UPLOAD | RL_SIGNUP | RL_RESET | RL_LOGIN | RL_LOGIN_IP | RL_VISIT |
// RL_VISIT_ALL. `scope` narrows the key further, e.g. the account being signed in
// to. With { perIp: false } the key is the scope alone (e.g. one account, any
// network; or, with no scope, everyone together).
// perNetwork: an IPv6 sender counts by their /64. Always so for one account, where
// nobody else is in the count. Not for the address alone unless asked: members on
// the same Wi-Fi share a /64, and only 3 of them could sign up in a minute.
export async function isRateLimited(request, limiter, scope = '', { perIp = true, perNetwork = Boolean(scope) } = {}) {
  if (!onWorkers) return false;
  try {
    const binding = getCloudflareContext().env[limiter];
    if (!binding) return false;
    const ip = clientIp(request) || 'unknown';
    const key = perIp ? `${limiter}:${perNetwork ? networkOf(ip) : ip}:${scope}` : `${limiter}:only:${scope}`;
    const { success } = await binding.limit({ key });
    if (!success && BLOCKED[limiter]) noteSecurity(BLOCKED[limiter]);
    return !success;
  } catch (error) {
    // Only the kind of error: its message could hold the key, and so the address.
    console.error('Rate limit check failed', error?.code || error?.name);
    return false;
  }
}

export function tooManyRequests() {
  return Response.json(
    { error: 'Too many attempts. Please wait a minute and try again.' },
    { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } }
  );
}
