// Our row for each supporter, and bringing it up to date. Stripe is the record:
// the row is only ever written from what Stripe says now. Stripe's own errors
// pass through as they are.
import prisma from '../prisma.js';
import { isMissing } from './renewal.js';
import { isSupporter, pickSubscription, rowFromSubscription } from './rules.js';
import { getStripe } from './stripe.js';

export const ENDED = ['canceled', 'incomplete_expired']; // nothing more will be charged
const NO_SUBSCRIPTION = { subscriptionId: null, status: null, amountPence: null, since: null, paidUntil: null, endsAt: null };

export const findRow = (userId) => prisma.supporter.findUnique({ where: { userId } });
export const updateRow = (userId, data) => prisma.supporter.update({ where: { userId }, data });
export const saveCustomer = (userId, stripeCustomerId) =>
  prisma.supporter.upsert({ where: { userId }, create: { userId, stripeCustomerId }, update: { stripeCustomerId } });
export const rowData = (sub) => (sub ? rowFromSubscription(sub) : NO_SUBSCRIPTION);
export const saveSubscription = (userId, sub) => updateRow(userId, rowData(sub));

// `param` tells a missing customer from a missing product.
export const isCustomerMissing = (error) => isMissing(error) && (!error.param || error.param === 'customer');

export async function listSubscriptions(stripe, customer) {
  try {
    return (await stripe.subscriptions.list({ customer, status: 'all', limit: 100 })).data;
  } catch (error) {
    if (isCustomerMissing(error)) return []; // deleting a customer ends their subscriptions
    throw error;
  }
}

// Always before listing subscriptions: a payment made on a page before it
// closed then shows up in the list.
export async function closeOpenPages(stripe, customer) {
  let pages;
  try {
    pages = (await stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 })).data;
  } catch (error) {
    if (isCustomerMissing(error)) return;
    throw error;
  }
  for (const page of pages) {
    try {
      await stripe.checkout.sessions.expire(page.id);
    } catch (error) {
      if (error?.type !== 'StripeInvalidRequestError') throw error;
      // Usually because it's just been paid or has expired. If it's still open,
      // someone could yet pay on it.
      const { status } = await stripe.checkout.sessions.retrieve(page.id);
      if (status === 'open') throw error;
    }
  }
}

// Two calls at once can each ask Stripe and then write, the older answer last.
// So whoever has just written the row asks Stripe again, and rewrites it if the
// answer has changed. Three times at most: each change also brings its own message.
async function checkAgain(userId, writtenRow, writtenSub) {
  let row = writtenRow;
  let sub = writtenSub;
  for (let times = 0; times < 3; times += 1) {
    // The row's own customer, as another call may have replaced it.
    const now = pickSubscription(await listSubscriptions(getStripe(), row.stripeCustomerId));
    if (JSON.stringify(rowData(now)) === JSON.stringify(rowData(sub))) break;
    row = await saveSubscription(userId, now);
    sub = now;
  }
  return row;
}

// For a member's own change, from Stripe's answer to it. The change is made, so
// not being able to ask again isn't their problem: Stripe's message about it
// asks again too.
export async function saveChange(userId, sub) {
  const row = await saveSubscription(userId, sub);
  try {
    return await checkAgain(userId, row, sub);
  } catch (error) {
    // Not the message: Stripe's can quote an email address or part of a key.
    console.error(`Couldn’t ask Stripe again about member ${userId}: ${error?.code || error?.type || error?.name}`);
    return row;
  }
}

// Brings our row up to date and gives it back, or null if there isn't one.
export async function syncMember(userId) {
  const row = await findRow(userId);
  if (!row) return null;
  const subs = await listSubscriptions(getStripe(), row.stripeCustomerId);
  const live = subs.filter(isSupporter);
  if (live.length > 1) {
    console.error(`Member ${userId} has more than one live Stripe subscription: ${live.map((sub) => sub.id).join(', ')}`);
  }
  const sub = pickSubscription(subs);
  return checkAgain(userId, await saveSubscription(userId, sub), sub);
}
