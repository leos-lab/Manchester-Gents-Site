// Counting people rather than pages, with nothing stored on their device: a
// one-way code from the IP address, the User-Agent and a random value that
// changes daily. Neither input is saved, and the value is only ever in Workers
// KV (with an expiry) and in memory. Never in Postgres: nightly backups would
// keep it for 60 days.
import { createHmac, randomBytes } from 'node:crypto';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const DAY_SECONDS = 24 * 60 * 60;
const kept = new Map(); // day → the value in KV
const spare = new Map(); // day → our own, for when there's no KV or it's failing

const dayFrom = (day, days) => new Date(Date.parse(day) + days * DAY_SECONDS * 1000).toISOString().slice(0, 10);
const random = () => randomBytes(32).toString('base64url');
const failed = (error) => console.error('Analytics: the daily value failed', error?.code || error?.name);

function binding() {
  try {
    return getCloudflareContext().env.VISIT_SALT || null;
  } catch {
    return null; // not on Cloudflare
  }
}

function spareFor(day) {
  if (!spare.has(day)) spare.set(day, random());
  return spare.get(day);
}

// Only what KV gives back is kept: until it does, we ask again next time.
async function fromKv(kv, day, ttl) {
  let value = await kv.get(day);
  if (!value) {
    // Writing then reading back isn't atomic in KV, so two Workers that both
    // find it missing may use different values: we accept that overlap, and
    // making tomorrow's ahead makes it rare.
    await kv.put(day, spareFor(day), { expirationTtl: ttl }).catch(failed);
    value = await kv.get(day);
  }
  if (value) kept.set(day, value);
  return value;
}

async function valueFor(day, ttl) {
  if (kept.has(day)) return kept.get(day);
  const kv = binding();
  if (kv) {
    try {
      const value = await fromKv(kv, day, ttl);
      if (value) return value;
    } catch (error) {
      failed(error);
    }
  }
  return spareFor(day);
}

export async function visitorCode({ ip, userAgent, day }) {
  // Older days are destroyed here too. Yesterday's stays for a request that
  // straddles midnight.
  for (const values of [kept, spare]) {
    for (const old of values.keys()) if (old < dayFrom(day, -1)) values.delete(old);
  }
  const [value] = await Promise.all([valueFor(day, 2 * DAY_SECONDS), valueFor(dayFrom(day, 1), 3 * DAY_SECONDS)]);
  return createHmac('sha256', Buffer.from(value, 'base64url')).update(`${ip || ''}\n${userAgent || ''}`).digest('base64url').slice(0, 22);
}
