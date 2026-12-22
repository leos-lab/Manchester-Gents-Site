// Joining, changing, cancelling, managing and ending support, and acting on
// Stripe's messages. Stripe is the record: our row is only ever written from
// what Stripe says now. Stripe's own errors pass through as they are;
// SupportError is only for our refusals.
import prisma from '../prisma.js';
import { notifyAdmins } from '../adminAlerts.js';
import { siteOrigin, supportStage } from './config.js';
import { LEAST, MOST, cash } from './money.js';
import { cancelNow, cancelRenewal, isMissing, settleRenewal, unpaidRenewal } from './renewal.js';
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
const rowData = (sub) => (sub ? rowFromSubscription(sub) : NO_SUBSCRIPTION);
const saveSubscription = (userId, sub) => updateRow(userId, rowData(sub));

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
async function saveChange(userId, sub) {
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

// A supporter's row, and their subscriptions as Stripe has them now. Anyone who
// isn't one is refused, once our row says so too.
async function supporterSubscriptions(userId) {
  const row = await findRow(userId);
  if (!row) throw notSupporter();
  const subs = await listSubscriptions(getStripe(), row.stripeCustomerId);
  if (subs.some(isSupporter)) return { row, subs };
  await saveChange(userId, pickSubscription(subs));
  throw notSupporter();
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
  const { subs } = await supporterSubscriptions(userId);
  const sub = pickSubscription(subs);
  if (rowData(sub).endsAt) {
    await saveChange(userId, sub);
    throw new SupportError('Your support is ending, so there’s no next payment to change.', 409, 'ending');
  }

  const changed = await getStripe().subscriptions.update(sub.id, {
    items: [{ id: sub.items.data[0].id, quantity: 1, price_data: monthlyPrice(amountPence) }],
    proration_behavior: 'none'
  });
  return supportView(await saveChange(userId, changed));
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

// Does this to each subscription that could still charge them, and gives back
// all of them as they are now. Those that make them a supporter go last, active
// ones after the rest: if one fails, they're still a supporter and can try again.
const LAST = ['past_due', 'active'];
async function endEach(stripe, subs, end) {
  const now = [];
  for (const sub of [...subs].sort((a, b) => LAST.indexOf(a.status) - LAST.indexOf(b.status))) now.push(ENDED.includes(sub.status) ? sub : await end(stripe, sub));
  return now;
}

// Keeps the days they've paid for. Without a payment there are none, and Stripe
// would go on trying the card until the period ends, so that ends now.
async function stopRenewing(stripe, sub) {
  if (sub.status !== 'active') return cancelNow(stripe, sub);
  // A date after this period, set in Stripe's dashboard, allows more payments.
  const ending = sub.cancel_at_period_end || (sub.cancel_at && sub.cancel_at <= sub.items.data[0].current_period_end);
  return ending ? sub : stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
}

// When what they agreed to isn't what would happen.
const CANCEL_WORDS = {
  ends_now_renewal: 'This month’s payment hasn’t been taken yet. If you cancel now, it won’t be, and your support ends today.',
  ends_now_failed: 'Your last payment didn’t go through, so if you cancel now your support ends today.',
  ends_later: 'Your support won’t end today. If you cancel, it lasts until the end of the month you’ve paid for.'
};

// They've cancelled by now, so nothing here may look like a failure to them:
// Stripe's messages finish what's left.
async function settleAfterCancel(stripe, subscriptionId) {
  try {
    return (await settleRenewal(stripe, subscriptionId))?.payment;
  } catch (error) {
    console.error(`Couldn’t settle the last payment of ${subscriptionId} yet: ${error?.code || error?.type || error?.name}`);
    return 'refund_due';
  }
}

// Nor may this. The row they had fills in what Stripe doesn't know.
async function saveAfterCancel(userId, row, sub) {
  try {
    return await saveChange(userId, sub);
  } catch (error) {
    console.error(`Couldn’t save that support was cancelled for member ${userId}: ${error?.code || error?.name}`);
    return { ...row, ...rowData(sub) };
  }
}

// If two renewals were being paid, the reply is about the first of these.
const PAYMENTS = ['refund_failed', 'refund_due', 'refunded', 'stopped'];

// `now` is what they agreed to: true for "ends today", false for "ends on…".
// Gives back what they see now, null if it ended at once, and what became of the
// payment if a renewal was being paid.
export async function cancelSupport(userId, { now }) {
  const { row, subs } = await supporterSubscriptions(userId);
  const stripe = getStripe();
  // Asked once, so what they're told and what's done can't differ.
  const renewing = [];
  for (const sub of subs) if (await unpaidRenewal(stripe, sub)) renewing.push(sub.id);

  // Only these keep the days they've paid for (stopRenewing).
  const endsLater = subs.some((sub) => sub.status === 'active' && !renewing.includes(sub.id));
  if (now === endsLater) {
    await saveChange(userId, pickSubscription(subs));
    const code = endsLater ? 'ends_later' : renewing.length ? 'ends_now_renewal' : 'ends_now_failed';
    throw new SupportError(CANCEL_WORDS[code], 409, code);
  }

  const end = (client, sub) => (renewing.includes(sub.id) ? cancelRenewal(client, sub) : stopRenewing(client, sub));
  const stopped = await endEach(stripe, subs, end);
  const settled = [];
  for (const id of renewing) settled.push(await settleAfterCancel(stripe, id));
  const support = supportView(await saveAfterCancel(userId, row, pickSubscription(stopped)));
  return { support, payment: PAYMENTS.find((payment) => settled.includes(payment)) || null };
}

// They've changed their mind about cancelling. If two were ending, only the one
// our row copies goes on, and if another still renews, nothing is restarted: they
// must never pay twice.
export async function resumeSupport(userId) {
  const { subs } = await supporterSubscriptions(userId);
  let sub = pickSubscription(subs);
  if (rowData(sub).endsAt) {
    // Stripe fills in the date for either kind, so it doesn't say which this is.
    const undo = sub.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: '' };
    sub = await getStripe().subscriptions.update(sub.id, undo);
  }
  return supportView(await saveChange(userId, sub));
}

// Ends every payment now. If it returns, nothing more will be charged; if Stripe
// can't confirm that, it throws and the row stays as it was, so it can be tried
// again.
export async function endSupport(userId) {
  const row = await findRow(userId);
  if (!row || !mayBePaying(row)) return;

  const stripe = getStripe();
  await closeOpenPages(stripe, row.stripeCustomerId);
  const ended = await endEach(stripe, await listSubscriptions(stripe, row.stripeCustomerId), cancelNow);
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
