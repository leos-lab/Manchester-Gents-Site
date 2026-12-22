// Acting on Stripe's messages.
import prisma from '../prisma.js';
import { notifyAdmins } from '../adminAlerts.js';
import { supportStage } from './config.js';
import { cancelNow, settleRenewal } from './renewal.js';
import { ENDED, closeOpenPages, findRow, listSubscriptions, saveCustomer, syncMember } from './rows.js';
import { isSupporter } from './rules.js';
import { getStripe } from './stripe.js';

// They paid on a page left open after their account was deleted.
async function endForGoneMember(userId, customer) {
  const stripe = getStripe();
  const live = (await listSubscriptions(stripe, customer)).filter((sub) => !ENDED.includes(sub.status));
  for (const sub of live) {
    await cancelNow(stripe, sub);
    // Each as it happens: if the next one fails, trying again won't find this one.
    console.error(`Member ${userId} is gone but still had support: cancelled ${sub.id} of Stripe customer ${customer}. Refund what they paid in Stripe.`);
  }
  return live.length ? 'ended' : 'ignored';
}

// If the row goes while a message is handled, their account was deleted, or
// claimed by someone new. Sent again, the message finds that out: anything a
// deleted member still pays is ended then.
async function syncForMessage(userId) {
  if (!(await syncMember(userId))) throw new Error(`The support row of member ${userId} went while a message was handled.`);
  return 'synced';
}

// Two joins at once can make two customers, and our row only knows one. It
// moves to the message's customer only when that's the one being paid on.
async function adoptCustomer(userId, customer) {
  const stripe = getStripe();
  const liveOn = async (id) => (await listSubscriptions(stripe, id)).filter(isSupporter);
  const theirs = await liveOn(customer);
  // A late message about an old customer. With no row it may even be someone
  // else's: whoever had this account before it was claimed (app/api/register).
  if (!theirs.length) return 'ignored';

  const row = await findRow(userId);
  if (row) {
    let own = await liveOn(row.stripeCustomerId);
    if (!own.length) {
      // Nothing may be left to pay on once we stop looking at this customer. Asked
      // again after, as they may have paid just before a page closed.
      await closeOpenPages(stripe, row.stripeCustomerId);
      own = await liveOn(row.stripeCustomerId);
    }
    if (own.length) {
      const ids = (subs) => subs.map((sub) => sub.id).join(', ');
      console.error(
        `Member ${userId} is paying on two Stripe customers: ${row.stripeCustomerId} (${ids(own)}) and ${customer} (${ids(theirs)}). Neither was cancelled.`
      );
      return 'ignored';
    }
  }
  await saveCustomer(userId, customer);
  return syncForMessage(userId);
}

const SUBSCRIPTION_MESSAGES = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];

// Brings the row of whoever a message is about up to date.
async function followCustomer(type, { customer, metadata }) {
  const aboutSubscription = SUBSCRIPTION_MESSAGES.includes(type);
  if (!customer || (!aboutSubscription && type !== 'checkout.session.completed')) return 'ignored';

  const row = await prisma.supporter.findUnique({ where: { stripeCustomerId: customer } });
  if (row) return syncForMessage(row.userId);
  // Dev and UAT share a Stripe account: another copy's members are never touched.
  if (!aboutSubscription || metadata?.stage !== supportStage() || !metadata.userId) return 'ignored';
  const { userId } = metadata;
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  return member ? adoptCustomer(userId, customer) : endForGoneMember(userId, customer);
}

const tellRefundFailed = (invoiceId, userId) =>
  notifyAdmins({
    title: 'Refund didn’t go through',
    body: `Stripe couldn’t refund invoice ${invoiceId}. Please sort it out in Stripe.`,
    path: `/admin/member/${userId}`,
    from: userId
  });

// Only messages tell the admins, never the member's own cancel: that always
// brings a message too, and they'd hear twice. They're told of the invoice that
// was settled: the message may be a late one about an earlier month.
async function settleForMessage(subscriptionId) {
  const settled = await settleRenewal(getStripe(), subscriptionId);
  if (settled?.payment === 'refund_failed') await tellRefundFailed(settled.invoiceId, settled.userId);
  return settled?.payment;
}

// A refund can fail days after Stripe took it on. Only ours have a stage.
async function refundFailed({ id, metadata, failure_reason: why }) {
  if (metadata?.stage !== supportStage()) return 'ignored';
  console.error(`Support: refund ${id} of invoice ${metadata.invoice}, member ${metadata.userId}, failed: ${why}`);
  await tellRefundFailed(metadata.invoice, metadata.userId);
  return 'refund_failed';
}

// Acts on a message from Stripe. It only says whom to look at: messages can be
// repeated, late or out of order, so what's true is always asked of Stripe. If
// this throws, Stripe must be told, so that it sends the message again.
export async function handleEvent({ type, data: { object } }) {
  if (type === 'refund.failed') return refundFailed(object);
  // A payment that was still going through when they cancelled.
  if (type === 'invoice.paid') {
    const subscriptionId = object.parent?.subscription_details?.subscription;
    return (subscriptionId && (await settleForMessage(subscriptionId))) || 'ignored';
  }
  const result = await followCustomer(type, object);
  if (type !== 'customer.subscription.deleted') return result;
  // Whatever that found: they're owed it even if their row or account has gone.
  return (await settleForMessage(object.id)) || result;
}
