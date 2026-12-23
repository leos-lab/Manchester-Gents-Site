// What someone agrees to when they support the club, in the words we use
// everywhere: the facts above our button and Stripe's, the full terms on their
// own page, and the email they get after joining. The subscription rules of
// 1 January 2027 say what has to be here (docs/superpowers/specs/
// 2026-12-23-support-2027-rules-design.md), so nothing goes without checking.
// Safe in the browser.
import { LEAST, MOST, USUAL, cash } from './money.js';

export const CONTACT = 'billing@manchestergents.com';

const REMINDERS = 'We’ll email you every six months, 3 to 10 days before that month’s payment.';
export const FACT = { pay: 'What you pay', renews: 'It renews', stop: 'To stop', first: 'First 14 days', reminders: 'Reminders', how: 'How to pay' };

// [what, words], in order. `pence` is null while no amount is chosen.
export function keyFacts(pence) {
  const amount = pence ? cash(pence) : 'the amount you choose';
  return [
    [FACT.pay, pence ? `${amount} today, then ${amount} every month on the same date.` : 'The amount you choose today, then the same every month on the same date.'],
    [FACT.renews, `By itself every month, until you stop it. There’s no minimum time, so the least you can pay in all is ${amount}.`],
    [FACT.stop, `Press “Cancel my support” on this page, or email ${CONTACT}. Any time, with no notice.`],
    [FACT.first, 'Change your mind and we’ll refund you in full. The full terms say how.'],
    [FACT.reminders, REMINDERS],
    [FACT.how, 'By card, Apple Pay or Google Pay.']
  ];
}

// The terms for this amount, on our own page.
export const termsPath = (pence) => `/support-the-club/terms${pence && pence !== USUAL ? `?amount=${pence}` : ''}`;

export function termsAmount(asked) {
  const pence = /^\d{1,6}$/.test(asked) ? Number(asked) : 0;
  return pence >= LEAST && pence <= MOST ? pence : USUAL;
}

// Above Stripe's pay button. Stripe takes 1,200 characters, and links like this.
export function payNote(pence, termsUrl) {
  const amount = cash(pence);
  return (
    `You pay ${amount} today, then ${amount} every month until you stop. It renews by itself, with no minimum time, so the least you can pay in all is ${amount}. ` +
    `To stop, press “Cancel my support” on the Support the club page or email ${CONTACT}, any time, with no notice. ` +
    `Change your mind in the first 14 days and we’ll refund you in full. ${REMINDERS} [Read the full terms](${termsUrl})`
  );
}

// [{ id, title, blocks: [paragraph] }]. `joined` and `lastDay` ("15 January
// 2027") are for the email: before they've joined there are none.
export function fullTerms(pence, { joined, lastDay } = {}) {
  const amount = cash(pence);
  return [
    {
      id: 'joining',
      title: 'What you’re joining',
      blocks: [
        'You pay an amount you choose every month, to help with the costs of running Manchester Gents. In return you get a Supporter badge on your website profile and on the members page, and your name in the thank-you list. They appear as soon as your payment goes through, and you can turn them off. You get nothing else that other members don’t. It isn’t a gift to a charity.'
      ]
    },
    {
      id: 'who',
      title: 'Who you’re paying',
      blocks: [
        `PinstripeHQ Ltd, which owns and runs the Manchester Gents website and app. Registered in England and Wales, company number 17553242. Address: 12 Costhorpe Villas, Worksop, S81 9QS. Email: ${CONTACT}.`
      ]
    },
    {
      id: 'pay',
      title: 'What you pay',
      blocks: [
        `${amount} when you join, then ${amount} every month on the same date, until you stop. In a shorter month it’s the last day. There are no other charges, and no minimum time, so the least you can pay in all is ${amount}.`,
        'We never change your amount. You can, on the Support the club page, and the new amount starts with your next payment.',
        'You can pay by card, Apple Pay or Google Pay. Stripe takes the payment for us, and your statement says MANCHESTER GENTS. If a payment doesn’t go through, Stripe tries again for two weeks. After that your support ends.'
      ]
    },
    {
      id: 'stop',
      title: 'How to stop',
      blocks: [
        `Sign in, open the Support the club page and press “Cancel my support”. Or email ${CONTACT}. You can stop at any time and don’t need to give notice: stop before your next payment date and you won’t be charged again.`,
        'Your badge stays until the end of the month you’ve paid for. We’ll email you to confirm the date it ends: within 24 hours if you stop on the website, or three working days if you tell us another way.'
      ]
    },
    {
      id: 'first-14-days',
      title: 'Your first 14 days',
      blocks: [
        `You have a legal right to cancel, without giving a reason, for 14 days after the day you join${lastDay ? `. You joined on ${joined}, so that’s until the end of ${lastDay}` : ''}. Press “Cancel my support” on the Support the club page, or tell us clearly any other way, like an email to ${CONTACT}.`,
        'Your support and your badge then end straight away, and we refund everything you’ve paid, to the card you paid with, within 14 days. We don’t keep anything for the days you’ve had.'
      ]
    },
    { id: 'reminders', title: 'Reminders', blocks: ['Every six months, we email you 3 to 10 days before that month’s payment. It says how much you’ll pay, when, and how to stop.'] },
    {
      id: 'wrong',
      title: 'If something’s wrong',
      blocks: [
        `Email ${CONTACT}. We’ll reply within five working days and do our best to put it right. If you’re not happy with our answer, Citizens Advice can give you free advice on 0808 223 1133. We’re not part of a dispute scheme or a trade code of conduct.`
      ]
    },
    {
      id: 'rights',
      title: 'Your legal rights',
      blocks: [
        'The Consumer Rights Act 2015 says a service must be provided with reasonable care and skill. If it isn’t, you can ask us to put it right or give you some of your money back. Nothing in these terms takes away your legal rights.'
      ]
    }
  ];
}
