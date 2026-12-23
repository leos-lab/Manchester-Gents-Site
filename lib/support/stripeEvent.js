// Reads a message from Stripe, and throws unless Stripe really signed it. Apart
// from stripe.js so that tests can use it for real.
import Stripe from 'stripe';

// `rawBody` is the text exactly as it arrived: parsing it first breaks the check.
export function readEvent(rawBody, signature) {
  // Workers only has the async kind of crypto.
  return Stripe.webhooks.constructEventAsync(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider());
}
