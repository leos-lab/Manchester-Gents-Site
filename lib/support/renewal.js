// Cancelling at once, so that nothing is left to pay, and what becomes of the
// last payment then. In the first 14 days it's refunded, whoever ended it. After
// that, only a renewal cancelled as it's being taken is: Stripe takes it about an
// hour after the month turns. Someone cancelling in that hour is told it won't be
// taken: cancelling at once stops it, and if it goes through at that very moment,
// it's refunded. Nothing about this is kept in our database: Stripe's record of
// the subscription says it all.
import { supportStage } from './config.js';
import { inFirstDays, stoppedByClub } from './rules.js';

// One is sent in the same call as the cancel, so a subscription only has it if
// that call ended it. Changing the words would leave refunds still due unpaid.
const NOTE = 'Cancelled on the website before this month’s payment was taken';
const FIRST_NOTE = 'Cancelled in the first 14 days, so everything paid is refunded';

const FIRST = 'subscription_create';
const RENEWAL = 'subscription_cycle';
const UNPAID = ['draft', 'open'];
// Stripe's answer is no, and asking again won't change it. Any other error may pass.
const REFUSALS = ['StripeInvalidRequestError', 'StripeCardError', 'StripePermissionError'];

export const isMissing = (error) => error?.code === 'resource_missing';

async function voidOne(stripe, id) {
  try {
    await stripe.invoices.voidInvoice(id);
  } catch (error) {
    if (error?.type !== 'StripeInvalidRequestError') throw error;
    // Usually because it's just been paid or voided. Stripe gives no code for
    // that, so it's asked.
    const { status } = await stripe.invoices.retrieve(id);
    if (status === 'open') throw error;
  }
}

// Stripe leaves a cancelled subscription's unpaid invoices open: it can try the
// card for some seconds more, and whoever has the link can pay for good. Only
// for one that has ended: voiding makes a failing one active again. Tries them
// all, then throws the first error.
export async function voidUnpaid(stripe, subscriptionId) {
  const { data } = await stripe.invoices.list({ subscription: subscriptionId, status: 'open', limit: 100 });
  const errors = [];
  for (const { id } of data) await voidOne(stripe, id).catch((error) => errors.push(error));
  if (errors.length) throw errors[0];
}

// Every way we end a subscription at once comes through here. Once it's
// cancelled, trouble with voiding is only logged: Stripe's message about the
// cancellation does it again.
export async function cancelNow(stripe, sub, details = {}) {
  let ended;
  try {
    ended = await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false, ...details });
  } catch (error) {
    if (!isMissing(error)) throw error;
    ended = { ...sub, status: 'canceled' }; // already gone
  }
  try {
    await voidUnpaid(stripe, sub.id);
  } catch (error) {
    console.error(`Couldn’t void what’s unpaid of ${sub.id} yet: ${error?.code || error?.type || error?.name}`);
  }
  return ended;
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

const noted = (comment) => (stripe, sub) => cancelNow(stripe, sub, { cancellation_details: { comment } });
export const cancelRenewal = noted(NOTE);
export const cancelFirst = noted(FIRST_NOTE); // only for someone in their first 14 days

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
    // Their bank has the money now, or will decide who does.
    if (error?.code === 'charge_disputed') return 'disputed';
    // Not the message: Stripe's can quote private things.
    if (REFUSALS.includes(error?.type)) return failed(error.code || error.type);
    throw error;
  }
}

// Stopped within the first 14 days: we said so when we ended it, however late
// Stripe heard, or it was done in Stripe by then. One set there to end with the
// month keeps the time it was set, unless that was us (hold.js): then it's when it
// ended that counts, as an admin may have removed them.
function stoppedInFirstDays(sub) {
  const at = stoppedByClub(sub) ? sub.ended_at : sub.canceled_at;
  return sub.cancellation_details?.comment === FIRST_NOTE || (Boolean(at) && inFirstDays(sub.start_date * 1000, at * 1000));
}

// Whoever ended this subscription: what became of the payment, refunding it if
// it was taken and is owed back, with the amount, and which invoice and member
// that was. Null if nothing's owed. Safe to repeat. Throws if Stripe can't be
// reached.
export async function settlePayment(stripe, subscriptionId) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['latest_invoice'] });
  const invoice = sub.latest_invoice;
  if (sub.status !== 'canceled' || sub.metadata?.stage !== supportStage()) return null;
  const about = { invoiceId: invoice?.id, userId: sub.metadata.userId, amountPence: invoice?.amount_paid };
  if (invoice?.billing_reason === FIRST) {
    if (invoice.status !== 'paid' || !stoppedInFirstDays(sub)) return null;
    return { ...about, payment: await refund(stripe, invoice, sub) };
  }
  if (sub.cancellation_details?.comment !== NOTE || invoice?.billing_reason !== RENEWAL) return null;
  // A voided one can't be paid, and Stripe never takes a draft once its
  // subscription has ended. Any other may still go through.
  let payment = ['void', 'draft'].includes(invoice.status) ? 'stopped' : 'refund_due';
  if (invoice.status === 'paid') payment = await refund(stripe, invoice, sub);
  return { ...about, payment };
}
