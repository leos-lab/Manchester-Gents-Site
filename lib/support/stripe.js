// The way to Stripe. Tests swap this whole file for a stand-in.
import Stripe from 'stripe';

// Made for each call: on Workers a connection can't outlive its request.
//   quick   for work that someone is waiting on but isn't about: gives up soon
export function getStripe({ quick = false } = {}) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY isn’t set.');
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: quick ? 0 : 2, timeout: quick ? 3000 : 10000 });
}
