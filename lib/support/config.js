// Whether supporting the club is switched on, and which copy of the site this
// is. Read when called, not at load, so tests can change the settings.
import { stageFromHost } from '../stage.js';

// NEXTAUTH_URL can be a comma-separated list: the first is the site's own.
const siteUrl = () => new URL((process.env.NEXTAUTH_URL || '').split(',')[0].trim() || 'http://localhost:3000');

export const siteOrigin = () => siteUrl().origin;
export const supportStage = () => stageFromHost(siteUrl().host);

// Off without all three Stripe settings. Real money is only ever taken on the
// live site, and the live site never pretends with a test key.
export function isSupportOpen() {
  const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: webhook, STRIPE_PRODUCT_ID: product } = process.env;
  if (!key || !webhook || !product) return false;
  const stage = supportStage();
  if (/^(sk|rk)_live_/.test(key) === (stage === 'prod')) return true;
  console.error(`Supporting the club is off: the Stripe key is the wrong kind for ${stage}.`);
  return false;
}
