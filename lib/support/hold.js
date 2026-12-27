// Stopping the monthly support of someone who's said they're under 18
// (lib/under18.js) while an admin checks, and carrying it on if they're
// unblocked. The month they've paid for runs on, nothing's refunded and nobody's
// emailed: they didn't stop it, we did. Stripe's record of the subscription says
// that (stoppedByClub in rules.js), so that one they'd stopped themselves stays
// stopped, and so that the messages Stripe sends us about it can be told apart.
import prisma from '../prisma.js';
import { ENDED, closeOpenPages, findRow, forLog, listSubscriptions, saveChange } from './rows.js';
import { cancelNow, unpaidRenewal } from './renewal.js';
import { endsWithMonth, pickSubscription, stoppedByClub } from './rules.js';
import { getStripe } from './stripe.js';

async function isBlocked(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { under18At: true } });
  return Boolean(user?.under18At);
}

// One that's failing, or about to be charged, ends now: otherwise Stripe would
// still take that payment.
async function stop(stripe, sub) {
  if (ENDED.includes(sub.status)) return sub;
  if (sub.status === 'active' && !(await unpaidRenewal(stripe, sub))) {
    return endsWithMonth(sub) ? sub : stripe.subscriptions.update(sub.id, { cancel_at_period_end: true, metadata: { stoppedByClub: 'renewal' } });
  }
  return cancelNow(stripe, await stripe.subscriptions.update(sub.id, { metadata: { stoppedByClub: 'now' } }));
}

// Throws if Stripe can't be reached.
export async function holdSupport(userId) {
  const row = await findRow(userId);
  if (!row || !(await isBlocked(userId))) return;
  const stripe = getStripe();
  // Nor may they join on a payment page they still have open.
  await closeOpenPages(stripe, row.stripeCustomerId);
  const now = [];
  for (const sub of await listSubscriptions(stripe, row.stripeCustomerId)) now.push(await stop(stripe, sub));
  await saveChange(userId, pickSubscription(now));
  // An admin unblocked them meanwhile, and found nothing to carry on yet.
  if (!(await isBlocked(userId))) await releaseSupport(userId);
}

// The same, but trouble is only logged: it's tried again within minutes.
export const holdSupportSoon = (userId) =>
  holdSupport(userId).catch((error) => console.error(`Couldn’t stop the support of member ${userId} from renewing yet:`, forLog(error)));

// Every few minutes (app/api/internal/report-reminders): whoever is blocked but
// still has a payment that renews, because Stripe couldn't be reached, they paid
// at that very moment, or they were blocked before this was here.
export async function holdWhatRenews() {
  const rows = await prisma.supporter.findMany({
    where: { status: { not: null, notIn: ENDED }, endsAt: null, user: { under18At: { not: null } } },
    select: { userId: true }
  });
  for (const { userId } of rows) await holdSupportSoon(userId);
}

// They've been unblocked: what we stopped goes on, unless it has ended. False if
// Stripe couldn't be reached. They can still carry it on themselves then, on the
// Support the club page, until it ends.
export async function releaseSupport(userId) {
  try {
    const row = await findRow(userId);
    if (!row?.status || ENDED.includes(row.status)) return true;
    const stripe = getStripe();
    const now = [];
    for (const sub of await listSubscriptions(stripe, row.stripeCustomerId)) {
      const ours = !ENDED.includes(sub.status) && stoppedByClub(sub);
      now.push(ours ? await stripe.subscriptions.update(sub.id, { ...(sub.cancel_at_period_end ? { cancel_at_period_end: false } : {}), metadata: { stoppedByClub: '' } }) : sub);
    }
    await saveChange(userId, pickSubscription(now));
    return true;
  } catch (error) {
    console.error(`Couldn’t carry on the support of member ${userId}, who’s been unblocked:`, forLog(error));
    return false;
  }
}
