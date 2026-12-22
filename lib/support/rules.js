// Stripe's subscription turned into our row, and what a member sees of it.
// Pure: no database, no Stripe.

// Still a supporter while Stripe retries a failed payment.
export const SUPPORTING = ['active', 'past_due'];

export const isSupporter = (row) => SUPPORTING.includes(row?.status);

// Which of a customer's subscriptions our row copies. A live one that isn't
// ending comes first: it will charge them again, so nobody may be told it's
// over. Of those, one that's paid for comes before one whose payment failed:
// they have the month, and cancelling goes by that. Then the oldest live one, so
// an accidental second can't take over; with none live, the newest.
export function pickSubscription(subs) {
  const oldestFirst = [...subs].sort((a, b) => a.start_date - b.start_date);
  const live = oldestFirst.filter(isSupporter);
  const goingOn = live.filter((sub) => !sub.cancel_at_period_end && !sub.cancel_at);
  return goingOn.find((sub) => sub.status === 'active') || goingOn[0] || live[0] || oldestFirst.at(-1) || null;
}

const date = (seconds) => new Date(seconds * 1000);

export function rowFromSubscription(sub) {
  const item = sub.items.data[0];
  // Stripe records a cancellation as a date, or as "at the period's end".
  const endsAt = sub.cancel_at || (sub.cancel_at_period_end ? item.current_period_end : null);
  return {
    subscriptionId: sub.id,
    status: sub.status,
    amountPence: item.price.unit_amount,
    since: date(sub.start_date),
    paidUntil: date(item.current_period_end),
    endsAt: endsAt ? date(endsAt) : null
  };
}

const iso = (value) => (value ? new Date(value).toISOString() : null);

export function supportView(row) {
  if (!isSupporter(row)) return null;
  // Failed first: until it ends, Stripe may still take the payment.
  const state = row.status === 'past_due' ? 'failed' : row.endsAt ? 'ending' : 'active';
  return {
    state,
    amountPence: row.amountPence,
    since: iso(row.since),
    nextPayment: state === 'active' ? iso(row.paidUntil) : null,
    endsAt: iso(row.endsAt),
    shown: row.shown
  };
}
