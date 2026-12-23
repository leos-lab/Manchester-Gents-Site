// Whether supporting the club is switched on, and which copy of the site this
// is. Read when called, not at load, so tests can change the settings.
import { stageFromHost } from '../stage.js';

// NEXTAUTH_URL can be a comma-separated list: the first is the site's own.
const siteUrl = () => new URL((process.env.NEXTAUTH_URL || '').split(',')[0].trim() || 'http://localhost:3000');

export const siteOrigin = () => siteUrl().origin;
export const supportStage = () => stageFromHost(siteUrl().host);

// The key Stripe's form uses in the browser. Not a secret.
export const publishableKey = () => process.env.STRIPE_PUBLISHABLE_KEY;

// Asked on every page, so each thing wrong is only logged once by each running
// copy of the site.
const logged = new Set();
function logOnce(message) {
  if (logged.has(message)) return;
  logged.add(message);
  console.error(message);
}

// Off without all four Stripe settings. Real money is only ever taken on the
// live site, and the live site never pretends with a test key.
export function isSupportOpen() {
  const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: webhook, STRIPE_PRODUCT_ID: product } = process.env;
  if (!key || !publishableKey() || !webhook || !product) return false;
  const stage = supportStage();
  const live = stage === 'prod';
  // Strict about the publishable one: anything else there, like the secret key
  // by mistake, would be sent to every browser.
  if (/^(sk|rk)_live_/.test(key) === live && publishableKey().startsWith(live ? 'pk_live_' : 'pk_test_')) return true;
  logOnce(`Supporting the club is off: a Stripe key is the wrong kind for ${stage}.`);
  return false;
}
