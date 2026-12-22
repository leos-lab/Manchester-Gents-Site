// Joining, changing, managing and ending support, and acting on Stripe's
// messages. Stripe is the record: our row is only ever written from what Stripe
// says now. Stripe's own errors pass through as they are; SupportError is only
// for our refusals.
import prisma from '../prisma.js';
import { siteOrigin, supportStage } from './config.js';
import { LEAST, MOST, cash } from './money.js';
import { isSupporter, pickSubscription, rowFromSubscription, supportView } from './rules.js';
import { getStripe } from './stripe.js';

// The message is shown to the member.
export class SupportError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const HOUR = 60 * 60 * 1000;
const ENDED = ['canceled', 'incomplete_expired']; // nothing more will be charged
const NO_SUBSCRIPTION = { subscriptionId: null, status: null, amountPence: null, since: null, paidUntil: null, endsAt: null };

const findRow = (userId) => prisma.supporter.findUnique({ where: { userId } });
const updateRow = (userId, data) => prisma.supporter.update({ where: { userId }, data });
const saveCustomer = (userId, stripeCustomerId) =>
  prisma.supporter.upsert({ where: { userId }, create: { userId, stripeCustomerId }, update: { stripeCustomerId } });
const saveSubscription = (userId, sub) => updateRow(userId, sub ? rowFromSubscription(sub) : NO_SUBSCRIPTION);

const notSupporter = () => new SupportError('You’re not a supporter at the moment.', 409, 'not_supporter');

function checkAmount(amountPence) {
  if (Number.isInteger(amountPence) && amountPence >= LEAST && amountPence <= MOST) return;
  throw new SupportError(`Enter an amount from ${cash(LEAST)} to ${cash(MOST)}, like 6 or 7.50.`, 400, 'bad_amount');
}

const monthlyPrice = (amountPence) => ({
  currency: 'gbp',
  product: process.env.STRIPE_PRODUCT_ID,
  recurring: { interval: 'month' },
  unit_amount: amountPence
});

const isMissing = (error) => error?.code === 'resource_missing';
// `param` tells a missing customer from a missing product.
const isCustomerMissing = (error) => isMissing(error) && (!error.param || error.param === 'customer');

async function listSubscriptions(stripe, customer) {
  try {
    return (await stripe.subscriptions.list({ customer, status: 'all', limit: 100 })).data;
  } catch (error) {
    if (isCustomerMissing(error)) return []; // deleting a customer ends their subscriptions
    throw error;
  }
}

// Always before listing subscriptions: a payment made on a page before it
// closed then shows up in the list.
async function closeOpenPages(stripe, customer) {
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

// Brings our row up to date, and gives it back with the subscription it copies.
async function refresh(userId) {
  const row = await findRow(userId);
  if (!row) return { row: null, sub: null };
  const subs = await listSubscriptions(getStripe(), row.stripeCustomerId);
  const live = subs.filter(isSupporter);
  if (live.length > 1) {
    console.error(`Member ${userId} has more than one live Stripe subscription: ${live.map((sub) => sub.id).join(', ')}`);
  }
  const sub = pickSubscription(subs);
  return { row: await saveSubscription(userId, sub), sub };
}

export async function syncMember(userId) {
  return (await refresh(userId)).row;
}

// The key makes two tabs at once get the same customer. The old id is in it so
// that replacing a deleted customer isn't answered with that same customer.
// Stripe repeats a key's first answer, even an error, for a day, and refuses it
// with a changed email: with the hour in it, that lasts an hour at most.
async function newCustomer(stripe, { id: userId, email }, oldCustomer) {
  const stage = supportStage();
  const { id: stripeCustomerId } = await stripe.customers.create(
    { email, metadata: { userId, stage } },
    { idempotencyKey: `mg-${stage}-customer-${userId}-${oldCustomer || 'new'}-${Math.floor(Date.now() / HOUR)}` }
  );
  await saveCustomer(userId, stripeCustomerId);
  return stripeCustomerId;
}

async function openCheckout(stripe, userId, customer, amountPence) {
  await closeOpenPages(stripe, customer);
  if (isSupporter(await syncMember(userId))) throw new SupportError('You’re already a supporter.', 409, 'already_supporter');

  // Saved first, so endSupport knows to look for a payment even if we stop here.
  await updateRow(userId, { checkoutAt: new Date() });
  const { client_secret: clientSecret } = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    allowed_payment_method_types: ['card'], // cards, with Apple Pay and Google Pay
    locale: 'en-GB',
    line_items: [{ quantity: 1, price_data: monthlyPrice(amountPence) }],
    subscription_data: { metadata: { userId, stage: supportStage() } },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe's shortest is 30 minutes
    // Stripe's form in a window over our page.
    ui_mode: 'embedded_page',
    redirect_on_completion: 'if_required', // a card stays in the window; a bank page comes back here
    return_url: `${siteOrigin()}/support-the-club?thanks=1`,
    branding_settings: { display_name: 'Manchester Gents', background_color: '#f7f4ed', button_color: '#ffd460', font_family: 'inter', border_style: 'pill' }
  });
  return { clientSecret };
}

export async function startSupport(member, amountPence) {
  checkAmount(amountPence);
  const stripe = getStripe();
  const row = await findRow(member.id);
  const customer = row?.stripeCustomerId || (await newCustomer(stripe, member, null));
  try {
    return await openCheckout(stripe, member.id, customer, amountPence);
  } catch (error) {
    if (!isCustomerMissing(error)) throw error;
    // Deleted in Stripe's dashboard. One more try, with a new one.
    return openCheckout(stripe, member.id, await newCustomer(stripe, member, customer), amountPence);
  }
}

// The new amount starts with the next payment; nothing is charged or refunded now.
export async function changeAmount(userId, amountPence) {
  checkAmount(amountPence);
  const { row, sub } = await refresh(userId);
  if (!isSupporter(row)) throw notSupporter();
  if (row.endsAt) throw new SupportError('Your support is ending, so there’s no next payment to change.', 409, 'ending');

  const changed = await getStripe().subscriptions.update(sub.id, {
    items: [{ id: sub.items.data[0].id, quantity: 1, price_data: monthlyPrice(amountPence) }],
    proration_behavior: 'none'
  });
  return supportView(await saveSubscription(userId, changed));
}

export async function openPortal(userId) {
  const row = await findRow(userId);
  if (!row) throw notSupporter();
  const { url } = await getStripe().billingPortal.sessions.create({
    customer: row.stripeCustomerId,
    return_url: `${siteOrigin()}/support-the-club?back=1`
  });
  return { url };
}

export async function setShown(userId, shown) {
  if (!(await findRow(userId))) throw notSupporter();
  return supportView(await updateRow(userId, { shown }));
}

// Stripe is only asked about someone who may be paying, so members who never
// did can leave whatever state Stripe is in. An open page lasts 31 minutes.
function mayBePaying({ status, checkoutAt }) {
  return Boolean(status && !ENDED.includes(status)) || Boolean(checkoutAt && Date.now() - checkoutAt < HOUR);
}

async function cancelNow(stripe, sub) {
  try {
    return await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
  } catch (error) {
    if (isMissing(error)) return { ...sub, status: 'canceled' }; // already gone
    throw error;
  }
}

// Ends every payment now. If it returns, nothing more will be charged; if Stripe
// can't confirm that, it throws and the row stays as it was, so it can be tried
// again.
export async function endSupport(userId) {
  const row = await findRow(userId);
  if (!row || !mayBePaying(row)) return;

  const stripe = getStripe();
  await closeOpenPages(stripe, row.stripeCustomerId);
  const ended = [];
  for (const sub of await listSubscriptions(stripe, row.stripeCustomerId)) {
    ended.push(ENDED.includes(sub.status) ? sub : await cancelNow(stripe, sub));
  }
  await saveSubscription(userId, pickSubscription(ended));
}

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

// Two joins at once can make two customers, and our row only knows one. It
// moves to the message's customer only when that's the one being paid on.
async function adoptCustomer(userId, customer) {
  const row = await findRow(userId);
  if (row) {
    const stripe = getStripe();
    const liveOn = async (id) => (await listSubscriptions(stripe, id)).filter(isSupporter);
    const theirs = await liveOn(customer);
    if (!theirs.length) return 'ignored'; // a late message about an old customer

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
  await syncMember(userId);
  return 'synced';
}

const SUBSCRIPTION_MESSAGES = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'];

// Acts on a message from Stripe. It only says whom to look at: messages can be
// repeated, late or out of order, so what's true is always asked of Stripe. If
// this throws, Stripe must be told, so that it sends the message again.
export async function handleEvent({ type, data }) {
  const aboutSubscription = SUBSCRIPTION_MESSAGES.includes(type);
  if (!aboutSubscription && type !== 'checkout.session.completed') return 'ignored';
  const { customer, metadata } = data.object;
  if (!customer) return 'ignored';

  const row = await prisma.supporter.findUnique({ where: { stripeCustomerId: customer } });
  if (row) {
    await syncMember(row.userId);
    return 'synced';
  }
  // Dev and UAT share a Stripe account: another copy's members are never touched.
  if (!aboutSubscription || metadata?.stage !== supportStage() || !metadata.userId) return 'ignored';
  const { userId } = metadata;
  const member = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  return member ? adoptCustomer(userId, customer) : endForGoneMember(userId, customer);
}

// Receipts go to the address Stripe has. Never throws: a new address must be
// saved whether or not Stripe hears of it.
export async function updateSupporterEmail(userId) {
  try {
    const row = await findRow(userId);
    if (!row) return;
    const { email } = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    await getStripe().customers.update(row.stripeCustomerId, { email });
  } catch (error) {
    // Not the message: Stripe's can quote the address.
    console.error(`Couldn’t give Stripe the new email address of member ${userId}: ${error?.code || error?.type || error?.name}`);
  }
}
