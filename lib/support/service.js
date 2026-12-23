// What members do: joining, changing, cancelling, managing and ending support.
// Stripe's own errors pass through as they are; SupportError is only for our
// refusals.
import { createHash } from 'node:crypto';
import prisma from '../prisma.js';
import { notifyAdmins } from '../adminAlerts.js';
import { siteOrigin, supportStage } from './config.js';
import { LEAST, MOST, cash } from './money.js';
import { cancelFirst, cancelNow, cancelRenewal, isMissing, settlePayment, unpaidRenewal } from './renewal.js';
import {
  ENDED,
  closeOpenPages,
  deleteRow,
  findRow,
  forLog,
  isCustomerDeleted,
  isCustomerMissing,
  listSubscriptions,
  rowData,
  saveChange,
  saveCustomer,
  saveSubscription,
  syncMember,
  updateRow
} from './rows.js';
import { inFirstDays, isSupporter, pickSubscription, supportView } from './rules.js';
import { getStripe } from './stripe.js';
import { payNote, termsPath } from './terms.js';

// The message is shown to the member.
export class SupportError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const HOUR = 60 * 60 * 1000;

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
// Stripe refuses a key with a changed email, so that's in it too, hashed. And it
// repeats a key's first answer, even an error, for a day: with the hour in it,
// that lasts an hour at most.
async function newCustomer(stripe, { id: userId, email }, oldCustomer) {
  const stage = supportStage();
  const address = createHash('sha256').update(email).digest('hex');
  const { id: stripeCustomerId } = await stripe.customers.create(
    { email, metadata: { userId, stage } },
    { idempotencyKey: `mg-${stage}-customer-${userId}-${oldCustomer || 'new'}-${address}-${Math.floor(Date.now() / HOUR)}` }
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
    custom_text: { submit: { message: payNote(amountPence, `${siteOrigin()}${termsPath(amountPence)}`) } }, // just above its button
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
    if (!isCustomerMissing(error) || !(await isCustomerDeleted(stripe, customer))) throw error;
    // Deleted in Stripe's dashboard. One more try, with a new one.
    return openCheckout(stripe, member.id, await newCustomer(stripe, member, customer), amountPence);
  }
}

// Stripe has made a member's change, so our database failing mustn't look like a
// failure to them: Stripe's message about it saves it later. The row they had
// fills in what Stripe doesn't know.
async function saveMadeChange(userId, row, sub) {
  try {
    return await saveChange(userId, sub);
  } catch (error) {
    console.error(`Couldn’t save the change Stripe made for member ${userId}: ${error?.code || error?.name}`);
    return { ...row, ...rowData(sub) };
  }
}

// The new amount starts with the next payment; nothing is charged or refunded now.
export async function changeAmount(userId, amountPence) {
  checkAmount(amountPence);
  const { row, subs } = await supporterSubscriptions(userId);
  const sub = pickSubscription(subs);
  if (rowData(sub).endsAt) {
    await saveChange(userId, sub);
    throw new SupportError('Your support is ending, so there’s no next payment to change.', 409, 'ending');
  }

  const changed = await getStripe().subscriptions.update(sub.id, {
    items: [{ id: sub.items.data[0].id, quantity: 1, price_data: monthlyPrice(amountPence) }],
    proration_behavior: 'none'
  });
  return supportView(await saveMadeChange(userId, row, changed));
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

// As far as our row knows. An open page lasts 31 minutes.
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
  ends_now_refund: 'You’re in your first 14 days, so if you cancel now your support ends today and we’ll refund you in full.',
  ends_now_renewal: 'This month’s payment hasn’t been taken yet. If you cancel now, it won’t be, and your support ends today.',
  ends_now_failed: 'Your last payment didn’t go through, so if you cancel now your support ends today.',
  ends_later: 'Your support won’t end today. If you cancel, it lasts until the end of the month you’ve paid for.'
};

// They've cancelled by now, so nothing here may look like a failure to them:
// Stripe's messages finish what's left.
async function settleAfterCancel(stripe, subscriptionId) {
  try {
    return (await settlePayment(stripe, subscriptionId))?.payment;
  } catch (error) {
    console.error(`Couldn’t settle the last payment of ${subscriptionId} yet: ${error?.code || error?.type || error?.name}`);
    return 'refund_due';
  }
}

// If two payments were settled, the reply is about the first of these.
const PAYMENTS = ['refund_failed', 'disputed', 'refund_due', 'refunded', 'stopped'];

// `now` and `refund` are what they agreed to: `now` is true for "ends today" and
// false for "ends on…", and `refund` is true if that came with their money back.
// Gives back what they see now, null if it ended at once, and what became of the
// payment if one was refunded or stopped.
export async function cancelSupport(userId, { now, refund = false }) {
  const { row, subs } = await supporterSubscriptions(userId);
  const stripe = getStripe();
  // Asked once, so what they're told and what's done can't differ.
  const renewing = [];
  for (const sub of subs) if (await unpaidRenewal(stripe, sub)) renewing.push(sub.id);

  const paid = subs.filter((sub) => sub.status === 'active' && !renewing.includes(sub.id));
  // In their first 14 days: it ends today, and settlePayment refunds it.
  // It only does that for ours, not one made by hand in Stripe.
  const ours = (sub) => sub.metadata?.stage === supportStage();
  const refunding = paid.filter((sub) => ours(sub) && inFirstDays(sub.start_date * 1000, Date.now())).map((sub) => sub.id);

  // Only the others keep the days they've paid for (stopRenewing).
  const endsLater = paid.length > refunding.length;
  const refunds = !endsLater && refunding.length > 0;
  if (now === endsLater || refund !== refunds) {
    await saveChange(userId, pickSubscription(subs));
    const code = endsLater ? 'ends_later' : refunds ? 'ends_now_refund' : renewing.length ? 'ends_now_renewal' : 'ends_now_failed';
    throw new SupportError(CANCEL_WORDS[code], 409, code);
  }

  const end = (client, sub) => {
    if (renewing.includes(sub.id)) return cancelRenewal(client, sub);
    return refunding.includes(sub.id) ? cancelFirst(client, sub) : stopRenewing(client, sub);
  };
  const stopped = await endEach(stripe, subs, end);
  const settled = [];
  for (const id of [...renewing, ...refunding]) settled.push(await settleAfterCancel(stripe, id));
  const support = supportView(await saveMadeChange(userId, row, pickSubscription(stopped)));
  return { support, payment: PAYMENTS.find((payment) => settled.includes(payment)) || null };
}

// They've changed their mind about cancelling. If two were ending, only the one
// our row copies goes on, and if another still renews, nothing is restarted: they
// must never pay twice.
export async function resumeSupport(userId) {
  const { row, subs } = await supporterSubscriptions(userId);
  let sub = pickSubscription(subs);
  if (rowData(sub).endsAt) {
    // Stripe fills in the date for either kind, so it doesn't say which this is.
    const undo = sub.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: '' };
    sub = await getStripe().subscriptions.update(sub.id, undo);
  }
  return supportView(await saveMadeChange(userId, row, sub));
}

// For a customer we're about to lose sight of. Asks after them first, so that
// one this key doesn't know can't pass for one with no subscriptions.
async function lastSubscriptions(stripe, customer) {
  if (await isCustomerDeleted(stripe, customer)) return [];
  await closeOpenPages(stripe, customer);
  return listSubscriptions(stripe, customer);
}

// Whoever never paid leaves nothing at Stripe. A paid invoice is a record kept
// for six years, so Stripe is asked for one, not our row. Only once nothing is
// live: deleting a customer also cancels their subscriptions. Never throws.
async function deleteIfNeverPaid(stripe, customer) {
  try {
    const { data: paid } = await stripe.invoices.list({ customer, status: 'paid', limit: 1 });
    if (!paid.length) await stripe.customers.del(customer);
  } catch (error) {
    if (isMissing(error)) return; // lastSubscriptions knew them, so they were deleted already
    console.error(`Couldn’t delete Stripe customer ${customer}. If they never paid, delete them in Stripe by hand:`, forLog(error));
  }
}

// Ends every payment now, for someone who's leaving. Throws if a payment might
// go on: nothing may be deleted then, and it can be tried again. For anyone who
// isn't paying, trouble with Stripe is only logged, so it never keeps them here.
//   removeRow   for someone made a placeholder: their row goes too, so whoever
//               has the account next can't be given their Stripe customer. Throws
//               for anyone if Stripe can't be asked
export async function endSupport(userId, { removeRow = false } = {}) {
  const row = await findRow(userId);
  if (!row) return;
  const { stripeCustomerId: customer, checkoutAt } = row;
  const knownPaying = mayBePaying(row);
  let blocks = removeRow || knownPaying;
  try {
    let stripe = getStripe({ quick: !blocks });
    const subs = await lastSubscriptions(stripe, customer);
    const live = subs.find((sub) => !ENDED.includes(sub.status));
    if (live && !knownPaying) {
      // A lost message. Saved now, so that if ending it fails, our row still
      // says so at the next try.
      blocks = true;
      stripe = getStripe();
      await saveSubscription(userId, live);
    }
    const { status } = await saveSubscription(userId, pickSubscription(await endEach(stripe, subs, cancelNow)));
    await deleteIfNeverPaid(stripe, customer);
    if (removeRow) await deleteRow(userId, { stripeCustomerId: customer, checkoutAt, status });
  } catch (error) {
    if (blocks) throw error;
    console.error(`Member ${userId} is leaving, and isn’t paying as far as we know, but Stripe customer ${customer} couldn’t be checked. Look them up in Stripe:`, forLog(error));
  }
}

// For whoever deletes an account, or makes it a placeholder: nobody may go on
// paying once they've left. False if that can't be confirmed, and then nothing
// may be changed.
export async function paymentsEnded(userId, options) {
  try {
    await endSupport(userId, options);
    return true;
  } catch (error) {
    console.error(`Couldn’t end the payments of member ${userId}:`, forLog(error));
    return false;
  }
}

// Customers the admins have heard "may have ended" about: Stripe sends a message
// again for as long as the cancel fails. Kept by each running copy of the site.
const toldMaybe = new Set();

// They paid after they'd left, so they may be owed it back.
//   sure   false if a cancel failed: it may have worked all the same, and then
//          no later message would find anything to tell them about
export async function tellPaidAfterLeaving(customer, { sure = true } = {}) {
  if (sure) toldMaybe.delete(customer);
  else if (toldMaybe.has(customer)) return;
  else toldMaybe.add(customer);
  await notifyAdmins({
    title: sure ? 'Payments ended after someone left' : 'Payments may have ended after someone left',
    body: sure
      ? `A former member still had a monthly payment, which has now ended. Please check in Stripe if customer ${customer} is owed a refund.`
      : `A former member still had a monthly payment, which may have ended. Please check in Stripe that it has, and if customer ${customer} is owed a refund.`,
    path: '/admin/members'
  });
}

// The same for a customer our rows no longer have: a placeholder's earlier
// owner's, or one replaced by another. Never throws, and gives up on Stripe soon:
// a sign-up may be waiting.
export async function dropCustomer(customer) {
  try {
    const stripe = getStripe({ quick: true });
    const subs = await lastSubscriptions(stripe, customer);
    let sure = false;
    try {
      await endEach(stripe, subs, cancelNow);
      sure = true;
    } finally {
      if (subs.some(isSupporter)) await tellPaidAfterLeaving(customer, { sure });
    }
    await deleteIfNeverPaid(stripe, customer);
  } catch (error) {
    console.error(`Stripe customer ${customer} isn’t anyone’s here now, but couldn’t be cleaned up. Look them up in Stripe:`, forLog(error));
  }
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
