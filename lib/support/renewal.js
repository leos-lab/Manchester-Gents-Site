// Cancelling at once, and what becomes of a renewal's payment then. Stripe
// takes it about an hour after the month turns. Someone cancelling in that hour
// is told it won't be taken: cancelling at once stops it, and if it goes through
// at that very moment, it's refunded. Nothing about this is kept in our database:
// Stripe's record of the subscription says it all.
import { supportStage } from './config.js';

// Sent in the same call as the cancel, so a subscription only has it if that
// call ended it. Changing the words would leave refunds still due unpaid.
const NOTE = 'Cancelled on the website before this month’s payment was taken';

const RENEWAL = 'subscription_cycle';
const UNPAID = ['draft', 'open'];
// Stripe's answer is no, and asking again won't change it. Any other error may pass.
const REFUSALS = ['StripeInvalidRequestError', 'StripeCardError', 'StripePermissionError'];

export const isMissing = (error) => error?.code === 'resource_missing';

export async function cancelNow(stripe, sub, details = {}) {
  try {
    return await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false, ...details });
  } catch (error) {
    if (isMissing(error)) return { ...sub, status: 'canceled' }; // already gone
    throw error;
  }
}

// The renewal this subscription is about to be charged for, if there is one.
// Only the newest counts: an older one can stay open for good after a failed
// payment, though they've paid for this month.
export async function unpaidRenewal(stripe, sub) {
  if (sub.status !== 'active') return null;
  const { data } = await stripe.invoices.list({ subscription: sub.id }); // newest first
  const renewal = data.find((invoice) => invoice.billing_reason === RENEWAL);
  return UNPAID.includes(renewal?.status) ? renewal : null;
}

export const cancelRenewal = (stripe, sub) => cancelNow(stripe, sub, { cancellation_details: { comment: NOTE } });

// The key makes a second try get the first one's answer. After a day Stripe
// forgets it, and then says the payment is already refunded.
async function refund(stripe, invoice, sub) {
  const { userId } = sub.metadata;
  const failed = (why) => {
    console.error(`Support: couldn’t refund invoice ${invoice.id} of ${sub.id}, member ${userId}: ${why}`);
    return 'refund_failed';
  };
  const { data } = await stripe.invoicePayments.list({ invoice: invoice.id, status: 'paid' });
  const paymentIntent = data[0]?.payment.payment_intent;
  if (!paymentIntent) return failed('no payment found');

  const stage = supportStage();
  try {
    const { status } = await stripe.refunds.create(
      { payment_intent: paymentIntent, metadata: { stage, userId, invoice: invoice.id } },
      { idempotencyKey: `mg-${stage}-refund-${invoice.id}` }
    );
    return ['failed', 'canceled'].includes(status) ? failed(status) : 'refunded';
  } catch (error) {
    if (error?.code === 'charge_already_refunded') return 'refunded';
    // Not the message: Stripe's can quote private things.
    if (REFUSALS.includes(error?.type)) return failed(error.code || error.type);
    throw error;
  }
}

// What became of the payment, refunding it if it was taken, and which invoice
// and member that was. Null unless cancelRenewal ended this subscription. Safe
// to repeat. Throws if Stripe can't be reached.
export async function settleRenewal(stripe, subscriptionId) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['latest_invoice'] });
  const invoice = sub.latest_invoice;
  const ours = sub.status === 'canceled' && sub.cancellation_details?.comment === NOTE && sub.metadata?.stage === supportStage();
  if (!ours || invoice?.billing_reason !== RENEWAL) return null;
  let payment = invoice.status === 'open' ? 'refund_due' : 'stopped'; // open: it may still go through
  if (invoice.status === 'paid') payment = await refund(stripe, invoice, sub);
  return { payment, invoiceId: invoice.id, userId: sub.metadata.userId };
}
