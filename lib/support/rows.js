// Our row for each supporter, and bringing it up to date. Stripe is the record:
// the row is only ever written from what Stripe says now. Stripe's own errors
// pass through as they are.
import prisma from '../prisma.js';
import { isMissing } from './renewal.js';
import { isSupporter, pickSubscription, rowFromSubscription } from './rules.js';
import { getStripe } from './stripe.js';

// What our calls to Stripe can throw is named like this, e.g.
// StripeConnectionError. Its library has others, for calls we don't make.
export const isStripeError = (error) => String(error?.type).startsWith('Stripe');

// Stripe's messages can quote an email address or part of a key, so only what
// kind of error it was is logged. Our own errors are logged whole.
export const forLog = (error) => (isStripeError(error) ? [error.type, error.code, error.requestId].filter(Boolean).join(' ') : error);

export const ENDED = ['canceled', 'incomplete_expired']; // nothing more will be charged
const NO_SUBSCRIPTION = { subscriptionId: null, status: null, amountPence: null, since: null, paidUntil: null, endsAt: null };

export const findRow = (userId) => prisma.supporter.findUnique({ where: { userId } });
export const updateRow = (userId, data) => prisma.supporter.update({ where: { userId }, data });
// Fails if any of this has changed since: they've opened the payment window or
// joined again meanwhile.
export const deleteRow = (userId, { stripeCustomerId, checkoutAt, status }) =>
  prisma.supporter.delete({ where: { userId, stripeCustomerId, checkoutAt, status } });
export const saveCustomer = (userId, stripeCustomerId) =>
  prisma.supporter.upsert({ where: { userId }, create: { userId, stripeCustomerId }, update: { stripeCustomerId } });
export const rowData = (sub) => (sub ? rowFromSubscription(sub) : NO_SUBSCRIPTION);
export const saveSubscription = (userId, sub) => updateRow(userId, rowData(sub));

// `param` tells a missing customer from a missing product.
export const isCustomerMissing = (error) => isMissing(error) && (!error.param || error.param === 'customer');

// The key is the wrong one, or another account's. They may still be paying on
// the right one, so this is never taken for "no subscriptions".
export class UnknownCustomerError extends Error {
  constructor(customer) {
    super(`Stripe has no customer ${customer}. Is STRIPE_SECRET_KEY the right account’s?`);
    this.name = 'UnknownCustomerError';
  }
}

// Elsewhere Stripe calls a customer missing both when they've been deleted and
// when this key's account never had them, though it still lists a deleted one's
// subscriptions and invoices. Only this tells which: a deleted one is still
// found, with little more than `deleted`.
async function findCustomer(stripe, customer) {
  try {
    return await stripe.customers.retrieve(customer);
  } catch (error) {
    if (isMissing(error)) throw new UnknownCustomerError(customer);
    throw error;
  }
}

export const isCustomerDeleted = async (stripe, customer) => Boolean((await findCustomer(stripe, customer)).deleted);

// Stripe's times are in whole seconds.
export const isCustomerFromBefore = async (stripe, customer, date) => (await findCustomer(stripe, customer)).created < Math.floor(date / 1000);

export async function listSubscriptions(stripe, customer) {
  try {
    return (await stripe.subscriptions.list({ customer, status: 'all', limit: 100 })).data;
  } catch (error) {
    // Deleting a customer ends their subscriptions.
    if (isCustomerMissing(error) && (await isCustomerDeleted(stripe, customer))) return [];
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
    if (isCustomerMissing(error) && (await isCustomerDeleted(stripe, customer))) return;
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
// not being able to check it again isn't their problem: Stripe's message about
// it does that too.
export async function saveChange(userId, sub) {
  const row = await saveSubscription(userId, sub);
  try {
    return await checkAgain(userId, row, sub);
  } catch (error) {
    // Not the message: Stripe's can quote an email address or part of a key.
    console.error(`Couldn’t check member ${userId}’s support a second time: ${error?.code || error?.type || error?.name}`);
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
