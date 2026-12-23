// What our emails to supporters say, in the shape lib/email.js sends. The
// reminder's and the ending ones' contents are set by the subscription rules
// (docs/superpowers/specs/2026-12-23-support-2027-rules-design.md): leaving
// anything out of a reminder can mean refunds. Pure: no sending, no Stripe.
import { cash } from './money.js';
import { dayBefore, lastRefundDay } from './rules.js';
import { CONTACT, FACT, fullTerms, keyFacts } from './terms.js';

// "1 July 2027" and "1 July", in London.
const dateFormat = (parts) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', ...parts });
  return (date) => format.format(date);
};
const fullDate = dateFormat({ year: 'numeric' });
const shortDate = dateFormat();

// `page`: the Support the club page's full address.
const seeOrStop = (page) => ({ label: 'See or stop your support', url: page });

// They've just joined: what they agreed to, and the full terms to keep.
export function joinedEmail({ pence, since, next, page }) {
  const joined = fullDate(since);
  const lastDay = fullDate(lastRefundDay(since));
  const amount = cash(pence);
  // The same facts as on the page, now with their dates.
  const now = {
    [FACT.pay]: `${amount} today, ${joined}, then ${amount} every month on the same date. Your next payment is on ${fullDate(next)}.`,
    [FACT.stop]: `Press “Cancel my support” on the Support the club page, or email ${CONTACT}. Any time, with no notice.`,
    [FACT.first]: `Cancel by the end of ${lastDay} and we’ll refund you in full.`
  };
  return {
    subject: 'You’re supporting Manchester Gents: your terms',
    preheader: `${amount} a month, and how to stop. Keep this email: it has your full terms.`,
    heading: 'Thank you for looking after the club',
    paragraphs: [`You now support Manchester Gents with ${amount} a month. Here’s what you’ve agreed to. Keep this email: it has your full terms.`],
    rows: keyFacts(pence)
      .filter(([what]) => what !== FACT.how)
      .map(([what, words]) => [what, now[what] || words]),
    sectionsTitle: 'The full terms',
    sections: fullTerms(pence, { joined, lastDay }),
    action: seeOrStop(page)
  };
}

function compared(pence, last) {
  if (!last) return '';
  if (last === pence) return ' That’s the same as your last one.';
  const [more, less] = [pence - last, last - pence];
  return more > 0 ? ` That’s ${cash(more)} more than your last one, which was ${cash(last)}.` : ` That’s ${cash(less)} less than your last one, which was ${cash(last)}.`;
}

// A payment is coming. `due` is when, `after` the one that follows it, `last`
// what the last one was, in pence, and `ends` the date it's set to stop, if any.
export function reminderEmail({ pence, last, due, after, ends = null, page }) {
  const amount = cash(pence);
  const eve = dayBefore(due);
  return {
    subject: `Reminder: ${amount} for Manchester Gents on ${shortDate(due)}`,
    preheader: `Your support renews by itself. To stop, cancel by the end of ${shortDate(eve)}.`,
    heading: `Your next payment is on ${shortDate(due)}`,
    paragraphs: [`Your support for Manchester Gents renews by itself. We’ll take ${amount} on ${fullDate(due)} unless you stop before then.`],
    rows: [
      ['This payment', `${amount} on ${fullDate(due)}.${compared(pence, last)}`],
      ['After that', ends ? `Your support ends on ${fullDate(ends)}. Until then, it’s ${amount} every month.` : `${amount} every month until you stop. The next is on ${fullDate(after)}.`],
      ['If you carry on', `The least you’ll pay from here is ${amount}, for the month from ${shortDate(due)}.`],
      [FACT.stop, `Press “Cancel my support” on the Support the club page by the end of ${fullDate(eve)}, and you won’t be charged again. Or email ${CONTACT} by then.`]
    ],
    action: seeOrStop(page),
    note: 'Happy to carry on? There’s nothing to do, and thank you. We send this every six months.'
  };
}

// They have another monthly payment: { pence, ends }, where `ends` is null if it
// goes on. Then nobody may be told that their support is over.
const MORE_THAN_ONE = 'You had more than one monthly payment to Manchester Gents.';
const otherOne = ({ pence, ends }) => `Your other one, of ${cash(pence)} a month, ${ends ? `ends on ${fullDate(ends)}` : 'carries on'}.`;

// What may still be taken before it ends, which only a change made in Stripe
// allows: `still` is one of these, or null.
const STILL = {
  charged: (pence) => `It ends on a later date than your next payment, so you’ll go on paying ${cash(pence)} a month until then.`,
  retried: () => 'Your last payment didn’t go through, and Stripe may try your card again before then.'
};

// It has been stopped, and lasts until `ends`: usually the end of the month
// they've paid for.
export function endsEmail({ ends, pence, still = null, other = null }) {
  const day = fullDate(ends);
  const last = still ? STILL[still](pence) : 'You won’t be charged again.';
  if (other && !other.ends) {
    return {
      subject: `One of your monthly payments ends on ${day}`,
      preheader: otherOne(other),
      heading: `One of your payments ends on ${day}`,
      paragraphs: [`${MORE_THAN_ONE} One of them, of ${cash(pence)} a month, ends on ${day}.${still ? ` ${last}` : ' You won’t be charged for that one again.'} ${otherOne(other)}`],
      note: `Didn’t expect this? Email ${CONTACT}.`
    };
  }
  return {
    subject: `You’ve stopped your support: it ends on ${day}`,
    preheader: last,
    heading: `Your support ends on ${day}`,
    paragraphs: [
      still ? `Your monthly support for Manchester Gents is set to end on ${day}. ${last}` : `You’ve stopped your monthly support for Manchester Gents. It ends on ${day}, and you won’t be charged again.`,
      'Your badge stays until then. Thank you for everything you’ve put in. You’re just as much a part of the club without it.'
    ],
    note: `Changed your mind, or didn’t do this? Open the Support the club page before ${shortDate(ends)}, or email ${CONTACT}.`
  };
}

// What became of the last payment (settlePayment in renewal.js), by its answer.
const MONEY = {
  refunded: (pence) => `We’re refunding the ${cash(pence)} you paid, to the same card. It can take a few days to reach you.`,
  refund_failed: (pence) => `We owe you ${cash(pence)} back, but couldn’t refund your card automatically. We’ll sort it out and refund you within 14 days.`,
  disputed: (pence) => `You’ve asked your bank for the ${cash(pence)} back, so it’ll come from them.`,
  refund_due: () => 'If this month’s payment still goes through, we’ll refund it in full.',
  stopped: () => 'This month’s payment won’t be taken.'
};

// It has ended. `payment` and `pence` are what became of the last payment and
// how much it was; `unpaid`: Stripe gave up on their card; `other`: as above.
export function endedEmail({ ended, payment, pence, unpaid = false, other = null }) {
  const day = fullDate(ended);
  const owed = ['refunded', 'refund_failed', 'disputed'].includes(payment);
  const money = MONEY[payment] ? [MONEY[payment](pence)] : [];
  const note = owed ? `Didn’t do this, or the refund hasn’t arrived after 14 days? Email ${CONTACT}.` : `Didn’t expect this? Email ${CONTACT}.`;
  if (other) {
    return {
      subject: `One of your monthly payments to Manchester Gents ended on ${day}`,
      preheader: otherOne(other),
      heading: `One of your payments ended on ${day}`,
      paragraphs: [`${MORE_THAN_ONE} One of them ended on ${day}, and you won’t be charged for that one again. ${otherOne(other)}`, ...money],
      note
    };
  }
  return {
    subject: `Your support for Manchester Gents ended on ${day}`,
    preheader: payment === 'refunded' ? 'We’re refunding you, and you won’t be charged again.' : 'You won’t be charged again.',
    heading: `Your support ended on ${day}`,
    paragraphs: [
      unpaid
        ? `Your last payment didn’t go through, so your monthly support for Manchester Gents ended on ${day}. We won’t try your card again.`
        : `Your monthly support for Manchester Gents has stopped. It ended on ${day}, and you won’t be charged again.`,
      ...money,
      'Thank you for everything you’ve put in. You’re just as much a part of the club without it.'
    ],
    note
  };
}
