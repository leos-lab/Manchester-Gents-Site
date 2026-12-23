// The emails to supporters (npm run test:unit): which of Stripe's messages sends
// one, to whom, and that each says everything the subscription rules of
// 1 January 2027 ask for. Stripe, the database and SMTP are the stand-ins from
// helpers/site.mjs.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db, load, mail, reset, setMailFails, stripe } from './helpers/site.mjs';

Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_madeup' });
mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-01T09:01:00Z') });

const { handleEvent } = await load('lib/support/messages.js');
const { cancelSupport } = await load('lib/support/service.js');
const { monthAfter } = await load('lib/support/notices.js');
const { fullTerms } = await load('lib/support/terms.js');
const { endedEmail, reminderEmail } = await load('lib/support/emails.js');

const PAGE = 'https://www.manchestergents.com/support-the-club';
const seconds = (text) => new Date(text) / 1000;
const today = (text) => mock.timers.setTime(new Date(text).getTime());

const theirs = () => stripe.subscriptions.rows[0];
const linked = { subscription_details: { subscription: 'sub_1', metadata: { userId: 'cal', stage: 'prod' } } };

// Joined on `start`, and paid up to `until`: `last` pence was their last payment.
async function supporter({ start = '2027-01-01T09:00:00Z', until = '2027-02-01T09:00:00Z', amount = 499, last = 499, stage = 'prod', to = 'cal@club.test' } = {}) {
  reset();
  stripe.emails.cus_cal = to;
  await db.user.create({ data: { id: 'cal', firstName: 'Callum', preferredName: 'Cal' } });
  await db.supporter.create({ data: { userId: 'cal', stripeCustomerId: 'cus_cal', subscriptionId: 'sub_1', status: 'active', amountPence: amount } });
  stripe.subscriptions.rows.push({
    id: 'sub_1', customer: 'cus_cal', status: 'active', start_date: seconds(start), cancel_at: null, cancel_at_period_end: false, canceled_at: null,
    cancellation_details: { comment: null }, latest_invoice: 'in_1', metadata: { userId: 'cal', stage },
    items: { data: [{ id: 'si_1', current_period_end: seconds(until), price: { unit_amount: amount } }] }
  });
  stripe.invoices.rows.push({
    id: 'in_1', customer: 'cus_cal', status: 'paid', billing_reason: 'subscription_create', amount_paid: last, metadata: {},
    parent: { subscription_details: { subscription: 'sub_1', metadata: { userId: 'cal', stage } } }
  });
  stripe.invoicePayments.rows.push({ id: 'inpay_1', invoice: 'in_1', status: 'paid', payment: { payment_intent: 'pi_1' } });
}
beforeEach(() => {
  today('2027-01-01T09:01:00Z');
  return supporter();
});

const message = (type, object, previous_attributes) => handleEvent({ id: 'evt_1', type, data: { object: structuredClone(object), previous_attributes } });
const joined = () => message('invoice.paid', stripe.invoices.rows[0]);
const upcoming = (parent = linked) => message('invoice.upcoming', { customer: 'cus_cal', billing_reason: 'upcoming', metadata: {}, parent });
const stops = () => message('customer.subscription.updated', theirs(), { cancel_at: null, cancel_at_period_end: false, canceled_at: null });
const over = () => message('customer.subscription.deleted', theirs());
const only = () => {
  assert.equal(mail.length, 1, `one email: ${mail.map((sent) => sent.subject)}`);
  assert.equal(mail[0].to, 'cal@club.test');
  assert.match(mail[0].text, /Hi Cal,/);
  assert.doesNotMatch(mail[0].text + mail[0].html, /undefined|null|NaN|Invalid|donat/i);
  return mail[0];
};
const says = (sent, ...wanted) => wanted.forEach((words) => assert.ok(sent.text.includes(words), `“${words}” in:\n${sent.text}`));

test('joining: the facts with their dates, and the full terms to keep', async () => {
  await joined();
  const sent = only();
  assert.equal(sent.subject, 'You’re supporting Manchester Gents: your terms');
  says(
    sent,
    'What you pay: £4.99 today, 1 January 2027, then £4.99 every month on the same date. Your next payment is on 1 February 2027.',
    'First 14 days: Cancel by the end of 15 January 2027 and we’ll refund you in full.',
    'on the Support the club page',
    'You joined on 1 January 2027, so that’s until the end of 15 January 2027.',
    'every six months, 3 to 10 days before',
    `See or stop your support: ${PAGE}`
  );
  for (const { title, blocks } of fullTerms(499, { joined: '1 January 2027', lastDay: '15 January 2027' })) says(sent, title, ...blocks);
  // In the HTML too, as that's what most people see.
  for (const words of ['12 Costhorpe Villas, Worksop, S81 9QS', 'The full terms', 'Consumer Rights Act 2015']) assert.ok(sent.html.includes(words), words);
});

test('later payments, and joining when it’s already over: no joining email', async () => {
  await message('invoice.paid', { ...stripe.invoices.rows[0], billing_reason: 'subscription_cycle' });
  theirs().status = 'canceled';
  await joined();
  assert.deepEqual(mail, []);
});

// Annex C of the guidance.
test('the reminder says everything it must, and what it’s for in its subject', async () => {
  await supporter({ until: '2027-07-01T08:00:00Z' });
  today('2027-06-24T08:00:00Z');
  await upcoming();
  const sent = only();
  assert.equal(sent.subject, 'Reminder: £4.99 for Manchester Gents on 1 July');
  says(
    sent,
    'renews by itself. We’ll take £4.99 on 1 July 2027 unless you stop before then.',
    'This payment: £4.99 on 1 July 2027. That’s the same as your last one.',
    'After that: £4.99 every month until you stop. The next is on 1 August 2027.',
    'The least you’ll pay from here is £4.99',
    'To stop: Press “Cancel my support” on the Support the club page by the end of 30 June 2027',
    'Or email billing@manchestergents.com by then.',
    `See or stop your support: ${PAGE}`
  );
});

test('the reminder when the amount has changed: the old one, and the difference', async () => {
  for (const [amount, last, words] of [
    [1000, 499, '£10 on 1 July 2027. That’s £5.01 more than your last one, which was £4.99.'],
    [300, 499, '£3 on 1 July 2027. That’s £1.99 less than your last one, which was £4.99.']
  ]) {
    await supporter({ until: '2027-07-01T08:00:00Z', amount, last });
    today('2027-06-24T08:00:00Z');
    await upcoming();
    says(only(), words);
  }
});

test('reminders come before every sixth month’s payment and no other', async () => {
  const start = new Date('2027-01-31T09:00:00Z');
  const reminded = [];
  for (let months = 1; months <= 18; months += 1) {
    const due = monthAfter(start, months);
    await supporter({ start: start.toISOString(), until: due.toISOString() });
    mock.timers.setTime(due - 7 * 864e5);
    await upcoming();
    if (mail.length) reminded.push([months, mail[0].subject]);
  }
  assert.deepEqual(reminded, [
    [6, 'Reminder: £4.99 for Manchester Gents on 31 July'],
    [12, 'Reminder: £4.99 for Manchester Gents on 31 January'],
    [18, 'Reminder: £4.99 for Manchester Gents on 31 July']
  ]);
});

test('the payment after a short month, the turn of a year, and a summer’s midnight', () => {
  const after = (since, months) => monthAfter(new Date(since), months).toISOString();
  assert.equal(after('2027-08-31T09:00:00Z', 6), '2028-02-29T09:00:00.000Z');
  assert.equal(after('2027-08-31T09:00:00Z', 7), '2028-03-31T09:00:00.000Z');
  assert.equal(after('2027-12-01T09:00:00Z', 1), '2028-01-01T09:00:00.000Z');
  // Due at 00:30 on 1 July here, so the last day to stop is 30 June.
  const { rows, subject } = reminderEmail({ pence: 499, last: 499, due: new Date('2027-06-30T23:30:00Z'), after: new Date('2027-07-30T23:30:00Z'), page: PAGE });
  assert.match(subject, /on 1 July$/);
  assert.match(rows.at(-1)[1], /by the end of 30 June 2027/);
});

test('no reminder for someone who’s stopping, has stopped, whose payment has passed, or who’s another stage’s', async () => {
  const cases = [
    () => Object.assign(theirs(), { cancel_at_period_end: true, cancel_at: theirs().items.data[0].current_period_end }),
    () => Object.assign(theirs(), { status: 'canceled' }),
    () => today('2027-07-01T09:30:00Z')
  ];
  for (const change of cases) {
    await supporter({ until: '2027-07-01T08:00:00Z' });
    today('2027-06-24T08:00:00Z');
    change();
    await upcoming();
    assert.deepEqual(mail, [], `${change}`);
  }
  today('2027-06-24T08:00:00Z');
  await supporter({ until: '2027-07-01T08:00:00Z' });
  await upcoming({ subscription_details: { subscription: 'sub_1', metadata: { userId: 'cal', stage: 'uat' } } });
  await upcoming(null);
  assert.deepEqual(mail, []);
  assert.deepEqual(stripe.calls, [], 'nor is Stripe asked about them');
});

test('stopping on the page: the date it ends, once, and nothing more when that day comes', async () => {
  today('2027-01-20T12:00:00Z');
  await cancelSupport('cal', { now: false });
  assert.deepEqual(mail, [], 'Stripe’s message sends it');
  await stops();
  const sent = only();
  assert.equal(sent.subject, 'You’ve stopped your support: it ends on 1 February 2027');
  says(sent, 'It ends on 1 February 2027, and you won’t be charged again.', 'Your badge stays until then.');

  // Another change to it isn't news.
  await message('customer.subscription.updated', theirs(), { metadata: {} });
  Object.assign(theirs(), { status: 'canceled', ended_at: theirs().cancel_at });
  today('2027-02-01T09:00:05Z');
  await over();
  only();
});

test('stopped and started again before we heard: no email', async () => {
  today('2027-01-20T12:00:00Z');
  await cancelSupport('cal', { now: false });
  const late = structuredClone(theirs());
  Object.assign(theirs(), { cancel_at_period_end: false, cancel_at: null, canceled_at: null });
  await message('customer.subscription.updated', late, { cancel_at_period_end: false });
  await message('customer.subscription.updated', theirs(), { cancel_at_period_end: true });
  assert.deepEqual(mail, []);
});

test('the first 14 days: one email, with what was paid and not the amount since chosen', async () => {
  await supporter({ amount: 1000, last: 499 });
  today('2027-01-09T12:00:00Z');
  await cancelSupport('cal', { now: true, refund: true });
  await over();
  const sent = only();
  assert.equal(sent.subject, 'Your support for Manchester Gents ended on 9 January 2027');
  says(sent, 'It ended on 9 January 2027, and you won’t be charged again.', 'We’re refunding the £4.99 you paid, to the same card.');
});

test('set in Stripe to end with the month, in the first 14 days: only that it has ended', async () => {
  today('2027-01-09T12:00:00Z');
  await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
  await stops();
  assert.deepEqual(mail, []);
  await over();
  says(only(), 'It ended on 9 January 2027', 'refunding the £4.99');
});

test('ended at once: by their card failing, or in Stripe after an email', async () => {
  today('2027-03-09T12:00:00Z');
  Object.assign(theirs(), { status: 'canceled', ended_at: seconds('2027-03-09T12:00:00Z'), canceled_at: seconds('2027-03-09T12:00:00Z'), cancellation_details: { comment: null, reason: 'payment_failed' } });
  await over();
  says(only(), 'Your last payment didn’t go through, so your monthly support for Manchester Gents ended on 9 March 2027.');
  mail.length = 0;
  theirs().cancellation_details.reason = 'cancellation_requested';
  await over();
  const { text } = only();
  assert.match(text, /ended on 9 March 2027, and you won’t be charged again/);
  assert.doesNotMatch(text, /refund/);
});

// A second live subscription, on this customer or their account's own.
async function another({ customer = 'cus_cal', ...rest } = {}) {
  stripe.emails[customer] = 'cal@club.test';
  stripe.subscriptions.rows.push({ ...structuredClone(theirs()), id: 'sub_2', customer, items: { data: [{ id: 'si_2', current_period_end: seconds('2027-02-01T09:00:00Z'), price: { unit_amount: 750 } }] }, ...rest });
}

test('one of two stopped: nobody still paying is told it’s all over', async () => {
  for (const customer of ['cus_cal', 'cus_other']) {
    await supporter();
    await another({ customer });
    db.supporter.rows[0].stripeCustomerId = customer;
    today('2027-01-09T12:00:00Z');
    await stripe.subscriptions.cancel('sub_1');
    await over();
    const sent = only();
    assert.equal(sent.subject, 'One of your monthly payments to Manchester Gents ended on 9 January 2027');
    says(sent, 'you won’t be charged for that one again. Your other one, of £7.50 a month, carries on.', 'We’re refunding the £4.99 you paid');
    assert.doesNotMatch(sent.text, /your monthly support for Manchester Gents has stopped|You won’t be charged again/i);
  }
  await supporter();
  await another();
  today('2027-01-20T12:00:00Z');
  await stripe.subscriptions.update('sub_1', { cancel_at_period_end: true });
  await stops();
  says(only(), 'One of them, of £4.99 a month, ends on 1 February 2027. You won’t be charged for that one again. Your other one, of £7.50 a month, carries on.');
});

test('one of two ended, the other ending: both are said', async () => {
  await another({ cancel_at_period_end: true, cancel_at: seconds('2027-02-01T09:00:00Z') });
  today('2027-01-09T12:00:00Z');
  await stripe.subscriptions.cancel('sub_1');
  await over();
  says(only(), 'Your other one, of £7.50 a month, ends on 1 February 2027.');
});

test('set in Stripe to end after more payments, or while one is failing: never “you won’t be charged again”', async () => {
  today('2027-01-20T12:00:00Z');
  Object.assign(theirs(), { cancel_at: seconds('2027-08-20T09:00:00Z') });
  await stops();
  const later = only();
  says(later, 'is set to end on 20 August 2027.', 'you’ll go on paying £4.99 a month until then.');
  assert.doesNotMatch(later.text, /charged again/);

  // So the reminder still comes.
  mail.length = 0;
  today('2027-06-24T08:00:00Z');
  theirs().items.data[0].current_period_end = seconds('2027-07-01T09:00:00Z');
  await upcoming();
  says(only(), 'This payment: £4.99 on 1 July 2027.', 'After that: Your support ends on 20 August 2027. Until then, it’s £4.99 every month.');

  today('2027-02-05T12:00:00Z');
  await supporter();
  Object.assign(theirs(), { status: 'past_due', cancel_at_period_end: true, cancel_at: seconds('2027-03-01T09:00:00Z') });
  theirs().items.data[0].current_period_end = seconds('2027-03-01T09:00:00Z');
  await stops();
  const failing = only();
  says(failing, 'Stripe may try your card again before then.');
  assert.doesNotMatch(failing.text, /charged again/);
});

test('paid, but Stripe doesn’t have it as active yet: it’s sent again later, so the terms do arrive', async () => {
  theirs().status = 'incomplete';
  await assert.rejects(joined(), /isn’t active yet/);
  theirs().status = 'active';
  await joined();
  only();
});

test('an account claimed by someone new: the one who paid never sees their name, nor hears of their support', async () => {
  await another({ customer: 'cus_new' });
  Object.assign(db.supporter.rows[0], { stripeCustomerId: 'cus_new' });
  Object.assign(db.user.rows[0], { createdAt: new Date('2027-02-10T09:00:00Z'), preferredName: 'Newcomer' });
  stripe.created.cus_cal = new Date('2027-01-01T09:00:00Z').getTime();
  today('2027-03-09T12:00:00Z');
  await stripe.subscriptions.cancel('sub_1');
  await over();
  assert.equal(mail.length, 1);
  assert.match(mail[0].text, /Hi there,/);
  assert.doesNotMatch(mail[0].text, /Newcomer|other one/);
});

test('each thing that can become of the last payment', () => {
  const about = (payment) => endedEmail({ ended: new Date(), payment, pence: 499 }).paragraphs.join(' ');
  assert.match(about('refund_failed'), /We owe you £4\.99 back.*within 14 days/);
  assert.match(about('disputed'), /You’ve asked your bank for the £4\.99 back/);
  assert.match(about('refund_due'), /If this month’s payment still goes through, we’ll refund it/);
  assert.match(about('stopped'), /This month’s payment won’t be taken/);
  assert.doesNotMatch(about(undefined), /refund|This month/);
});

test('someone who never finished paying hears nothing', async () => {
  stripe.invoices.rows[0].status = 'void';
  theirs().status = 'canceled';
  await over();
  assert.deepEqual(mail, []);
});

test('whoever has gone still hears, at the address Stripe has; a placeholder’s name isn’t used', async () => {
  today('2027-03-09T12:00:00Z');
  await stripe.subscriptions.cancel('sub_1');
  db.user.rows.length = 0;
  db.supporter.rows.length = 0;
  await over();
  assert.equal(mail[0].to, 'cal@club.test');
  assert.match(mail[0].text, /Hi there,/);
  mail.length = 0;
  await db.user.create({ data: { id: 'cal', firstName: 'Placeholder', isPlaceholder: true } });
  await over();
  assert.match(mail[0].text, /Hi there,/);
});

test('nobody to write to: the e2e members, and a customer deleted in Stripe', async () => {
  await supporter({ to: 'e2e-support-1@example.com' });
  await joined();
  await supporter();
  await stripe.customers.del('cus_cal');
  await over();
  assert.deepEqual(mail, []);
});

test('an email that can’t be sent: Stripe is told, tries again, and nothing is refunded twice', async () => {
  today('2027-01-09T12:00:00Z');
  await cancelSupport('cal', { now: true, refund: true });
  setMailFails(true);
  await assert.rejects(over(), /SMTP is down/);
  setMailFails(false);
  assert.equal(await over(), 'refunded');
  only();
  assert.equal(stripe.refunds.rows.length, 1);
});

test('an address the mail server refuses: logged without the address, and not tried again', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  setMailFails(new Error('Can’t send mail to cal@club.test: RCPT TO answered 550'));
  await joined();
  assert.equal(errors.mock.callCount(), 1);
  assert.match(errors.mock.calls[0].arguments.join(' '), /member cal/);
  assert.doesNotMatch(errors.mock.calls[0].arguments.join(' '), /@/);
});
