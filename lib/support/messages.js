// Acting on Stripe's messages.
import prisma from '../prisma.js';
import { notifyAdmins } from '../adminAlerts.js';
import { supportStage } from './config.js';
import { cancelNow, settleRenewal, voidUnpaid } from './renewal.js';
import { ENDED, closeOpenPages, findRow, isCustomerFromBefore, listSubscriptions, saveCustomer, syncMember } from './rows.js';
import { isSupporter } from './rules.js';
import { dropCustomer, tellPaidAfterLeaving } from './service.js';
import { getStripe } from './stripe.js';

// They paid on a page left open after they'd gone, or on a customer our row
// didn't have.
async function endForGoneMember(userId, customer) {
  const stripe = getStripe();
  const live = (await listSubscriptions(stripe, customer)).filter((sub) => !ENDED.includes(sub.status));
  let ended = false;
  try {
    for (const sub of live) {
      await cancelNow(stripe, sub);
      ended = true;
      console.error(`Member ${userId}, or whoever had that account before, has left but still had support: cancelled ${sub.id} of Stripe customer ${customer}. Refund what they paid in Stripe.`);
    }
  } finally {
    // Even if one failed: trying again won't find those that have ended.
    if (live.length) await tellPaidAfterLeaving(customer, { sure: ended });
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

// Stripe sends several messages about one payment, and more every month. Kept by
// each running copy of the site, so a new copy may tell them again.
const toldOfTwo = new Set();
async function tellPayingTwice(userId, customers) {
  const key = customers.join();
  if (toldOfTwo.has(key)) return;
  toldOfTwo.add(key);
  await notifyAdmins({
    title: 'A member is paying twice',
    body: `They have two Stripe customers, ${customers.join(' and ')}. Neither was cancelled. Please sort it out in Stripe.`,
    path: `/admin/member/${userId}`,
    from: userId
  });
}

// Two joins at once can make two customers, and our row only knows one. It
// moves to the message's customer only when that's the one being paid on.
async function adoptCustomer(userId, customer) {
  const stripe = getStripe();
  const liveOn = async (id) => (await listSubscriptions(stripe, id)).filter(isSupporter);
  const theirs = await liveOn(customer);
  // A late message about an old customer.
  if (!theirs.length) return 'ignored';

  const row = await findRow(userId);
  const before = row?.stripeCustomerId;
  // Another message has just done this.
  if (before === customer) return syncForMessage(userId);
  if (before) {
    let own = await liveOn(before);
    if (!own.length) {
      // Nothing may be left to pay on once we stop looking at this customer. Asked
      // again after, as they may have paid just before a page closed.
      await closeOpenPages(stripe, before);
      own = await liveOn(before);
    }
    if (own.length) {
      const ids = (subs) => subs.map((sub) => sub.id).join(', ');
      console.error(
        `Member ${userId} is paying on two Stripe customers: ${before} (${ids(own)}) and ${customer} (${ids(theirs)}). Neither was cancelled.`
      );
      await tellPayingTwice(userId, [before, customer]);
      return 'ignored';
    }
  }
  await saveCustomer(userId, customer);
  if (before) await dropCustomer(before);
  return syncForMessage(userId);
}

const SUBSCRIPTION_MESSAGES = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];

// Brings the row of whoever a message is about up to date. Someone made a
// placeholder is no longer a member: like anyone gone, they mustn't be charged.
async function followCustomer(type, { customer, metadata }) {
  const aboutSubscription = SUBSCRIPTION_MESSAGES.includes(type);
  if (!customer || (!aboutSubscription && type !== 'checkout.session.completed')) return 'ignored';

  const row = await prisma.supporter.findUnique({ where: { stripeCustomerId: customer } });
  if (row) {
    const member = await prisma.user.findUnique({ where: { id: row.userId }, select: { isPlaceholder: true } });
    if (!member?.isPlaceholder) return syncForMessage(row.userId);
    const result = await endForGoneMember(row.userId, customer);
    await syncMember(row.userId);
    return result;
  }
  // Dev and UAT share a Stripe account: another copy's members are never touched.
  if (!aboutSubscription || metadata?.stage !== supportStage() || !metadata.userId) return 'ignored';
  const { userId } = metadata;
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { isPlaceholder: true, createdAt: true } });
  if (!member || member.isPlaceholder) return endForGoneMember(userId, customer);
  // Whoever claims a placeholder keeps its id, but its createdAt starts again
  // (app/api/register). A customer from before then is the earlier person's.
  if (await isCustomerFromBefore(getStripe(), customer, member.createdAt)) return endForGoneMember(userId, customer);
  return adoptCustomer(userId, customer);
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
  // Whatever that found: nothing may be left to pay, and a refund is owed, even
  // if their row or account has gone. This also covers one ended on Stripe's own
  // page or after its last try, and one that couldn't be voided when we ended it.
  let payment;
  try {
    if (object.metadata?.stage === supportStage()) await voidUnpaid(getStripe(), object.id);
  } finally {
    // Even if that failed: a refund mustn't wait for it.
    payment = await settleForMessage(object.id);
  }
  return payment || result;
}
