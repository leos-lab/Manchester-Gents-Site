// The way to Stripe. Tests swap this whole file for a stand-in.
import Stripe from 'stripe';

// Made for each call: on Workers a connection can't outlive its request.
export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY isn’t set.');
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2, timeout: 10000 });
}
