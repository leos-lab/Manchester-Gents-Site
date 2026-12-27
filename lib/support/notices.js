// Which of our emails one of Stripe's messages calls for, and sending it: when
// they join, before every sixth month's payment, and when their support is
// stopped or ends, however that came about. Nothing's stored: the message says
// when to write, and Stripe what's true now. If this throws, Stripe sends the
// message again, so it's the last thing done about one. Not when we stopped it
// ourselves (hold.js): the words are for someone who did, or whose card failed.
import prisma from '../prisma.js';
import { sendSupportEmail } from '../email.js';
import { isRefusedAddress } from '../mailErrors.js';
import { siteOrigin, supportStage } from './config.js';
import { endedEmail, endsEmail, joinedEmail, reminderEmail } from './emails.js';
import { findRow, listSubscriptions } from './rows.js';
import { isSupporter, pickSubscription, rowFromSubscription, stoppedByClub } from './rules.js';
import { getStripe } from './stripe.js';

const REMIND_EVERY = 6; // months
const HOUR = 60 * 60; // Stripe's times are in seconds

const page = () => `${siteOrigin()}/support-the-club`;
const ending = (sub) => Boolean(sub.cancel_at || sub.cancel_at_period_end);
// It ran to the end they'd already been told of.
const endedOnTime = (sub) => Boolean(sub.cancel_at) && sub.ended_at >= sub.cancel_at - HOUR;

// In UTC, as Stripe counts months: someone who joined on the 31st pays on the
// last day of a shorter month, never in the one after.
const monthNumber = (date) => date.getUTCFullYear() * 12 + date.getUTCMonth();
export function monthAfter(since, months) {
  const number = monthNumber(since) + months;
  const [year, month] = [Math.floor(number / 12), number % 12];
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const date = new Date(since);
  date.setUTCFullYear(year, month, Math.min(since.getUTCDate(), lastDay));
  return date;
}

async function lastPaid(stripe, sub) {
  return (await stripe.invoices.list({ subscription: sub.id, status: 'paid', limit: 1 })).data[0] || null;
}

// What may still be taken before it ends (STILL in emails.js). The page only ever
// ends one with the month they've paid for, but Stripe's dashboard takes any date.
function stillToPay(sub, { endsAt, paidUntil }) {
  if (endsAt - paidUntil > HOUR * 1000) return 'charged';
  return sub.status === 'past_due' ? 'retried' : null;
}

// What each message may call for: { asks: whether this one does, going by what it
// says, write: the email, or null if that isn't so any more }. `other` finds
// another live subscription of theirs, if they have one.
const NOTICES = {
  'invoice.paid': {
    asks: (invoice) => invoice.billing_reason === 'subscription_create',
    write: (stripe, sub, { object: invoice }) => {
      // Sent again later: these terms must reach them.
      if (sub.status === 'incomplete') throw new Error(`${sub.id} has been paid, but isn’t active yet.`);
      if (!isSupporter(sub)) return null; // already over, and they hear about that
      const { since, paidUntil } = rowFromSubscription(sub);
      return joinedEmail({ pence: invoice.amount_paid, since, next: paidUntil, page: page() });
    }
  },
  // Stripe sends this a week before each payment (documentation/ENVIRONMENTS.md).
  'invoice.upcoming': {
    asks: () => true,
    write: async (stripe, sub) => {
      const { since, paidUntil: due, amountPence: pence, endsAt: ends } = rowFromSubscription(sub);
      if (!isSupporter(sub) || (ends && ends <= due)) return null;
      const months = monthNumber(due) - monthNumber(since);
      if (!months || months % REMIND_EVERY || due < Date.now()) return null;
      return reminderEmail({ pence, last: (await lastPaid(stripe, sub))?.amount_paid, due, after: monthAfter(since, months + 1), ends, page: page() });
    }
  },
  'customer.subscription.updated': {
    // Only the message about stopping has these in what it was before.
    asks: (sub, before) => ending(sub) && ('cancel_at' in before || 'cancel_at_period_end' in before),
    write: async (stripe, sub, { other }) => {
      if (stoppedByClub(sub) || !ending(sub) || (sub.status === 'canceled' && !endedOnTime(sub))) return null;
      const row = rowFromSubscription(sub);
      return endsEmail({ ends: row.endsAt, pence: row.amountPence, still: stillToPay(sub, row), other: await other() });
    }
  },
  'customer.subscription.deleted': {
    asks: () => true,
    write: async (stripe, sub, { settled, other }) => {
      if (sub.status !== 'canceled' || endedOnTime(sub)) return null; // they know already
      if (stoppedByClub(sub) === 'now') return null;
      if (!(await lastPaid(stripe, sub))) return null; // they never finished joining
      return endedEmail({
        ended: new Date(sub.ended_at * 1000),
        payment: settled?.payment,
        pence: settled?.amountPence,
        unpaid: sub.cancellation_details?.reason === 'payment_failed',
        other: await other()
      });
    }
  }
};

const stageOf = (object) => (object.metadata?.stage ? object.metadata : object.parent?.subscription_details?.metadata)?.stage;

// Whoever pays on this customer. The address is the one Stripe has, which follows
// the member's: their account may have gone by now, and they still need to hear.
// `member` is null then, and if someone new has claimed the account since.
async function reader(stripe, sub) {
  const { email, created } = await stripe.customers.retrieve(sub.customer);
  // Nobody can have an address there: only the e2e members do.
  if (!email || email.endsWith('@example.com')) return null;
  const user = await prisma.user.findUnique({
    where: { id: sub.metadata.userId },
    select: { id: true, preferredName: true, firstName: true, isPlaceholder: true, createdAt: true }
  });
  const same = user && !user.isPlaceholder && created >= Math.floor(user.createdAt / 1000);
  return { to: email, member: same ? user : null };
}

// Another monthly payment they have, on this customer or their account's own.
async function otherSupport(stripe, sub, member) {
  const row = member && (await findRow(member.id));
  const others = [];
  for (const customer of new Set([sub.customer, row?.stripeCustomerId || sub.customer])) others.push(...(await listSubscriptions(stripe, customer)));
  const other = pickSubscription(others.filter((each) => each.id !== sub.id && isSupporter(each)));
  if (!other) return null;
  const { amountPence: pence, endsAt: ends } = rowFromSubscription(other);
  return { pence, ends };
}

// `settled` is what became of an ended subscription's last payment
// (settlePayment), if anything.
export async function sendNotice({ type, data: { object, previous_attributes: before } }, settled) {
  const notice = NOTICES[type];
  if (stageOf(object) !== supportStage() || !notice?.asks(object, before || {})) return;
  const id = object.parent?.subscription_details?.subscription || object.id;
  const stripe = getStripe();
  const sub = await stripe.subscriptions.retrieve(id);
  const read = await reader(stripe, sub);
  if (!read) return;
  const { to, member } = read;
  const email = await notice.write(stripe, sub, { object, settled, other: () => otherSupport(stripe, sub, member) });
  if (!email) return;
  try {
    await sendSupportEmail({ to, name: member?.preferredName || member?.firstName, ...email });
  } catch (error) {
    if (!isRefusedAddress(error)) throw error;
    console.error(`Support: the mail server refused member ${sub.metadata.userId}’s address, so they haven’t had the email about ${sub.id} (${type}).`);
  }
}
