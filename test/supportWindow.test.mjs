// Paying in a window (npm run test:unit): Stripe's script and form behind it
// (components/support/payForm.js), with a stand-in page, script and form.
// Nothing of Stripe's is loaded.
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from './helpers/site.mjs';

mock.timers.enable({ apis: ['setTimeout'] });
const settle = () => new Promise((resolve) => setImmediate(resolve));

globalThis.window = globalThis;
let tags; // the script tags on the page
globalThis.document = {
  createElement: (name) => ({ name, remove() { tags = tags.filter((tag) => tag !== this); } }),
  head: { append: (tag) => tags.push(tag) }
};

let asked; // our own calls
let answer; // what they get
globalThis.fetch = async (url, options) => {
  if (options.signal?.aborted) throw options.signal.reason;
  asked.push({ url, method: options.method, body: JSON.parse(options.body) });
  return answer(options);
};

let forms; // Stripe's, in the order they were made
let whenMade; // holds the making of a form back
const fakeStripe = (key) => ({
  createEmbeddedCheckoutPage: async ({ fetchClientSecret, onComplete }) => {
    // As the real one: one at a time.
    if (forms.some((form) => !form.gone)) throw new Error('You cannot have multiple Embedded Checkout objects.');
    const form = { key, onComplete, on: null, gone: false, mount(place) { this.on = place; }, destroy() { this.gone = true; } };
    forms.push(form);
    // Nothing of Stripe's says what it does if this fails, so expect the worst:
    // it never answers, and is in the way of the next one.
    form.secret = await fetchClientSecret().catch(() => new Promise(() => {}));
    await whenMade;
    return form;
  }
});
const scriptLoads = async () => {
  globalThis.Stripe = fakeStripe;
  tags.at(-1).onload();
  await settle();
};

let payForm;
let copy = 0;
beforeEach(async () => {
  tags = [];
  asked = [];
  forms = [];
  whenMade = null;
  delete globalThis.Stripe;
  answer = async () => Response.json({ clientSecret: 'cs_1_secret' });
  // A fresh page: nothing loaded yet.
  payForm = await load(`components/support/payForm.js?${(copy += 1)}`);
});

const open = (amountPence = 499) => {
  const seen = [];
  const on = (name) => (...args) => seen.push([name, ...args]);
  const close = payForm.openPayForm({ amountPence, publishableKey: 'pk_test_x', place: 'the cream part', onReady: on('ready'), onFail: on('fail'), onAlready: on('already'), onPaid: on('paid') });
  return { seen, close };
};

test('opening: the script, then a Checkout for this amount, then the form in its place', async () => {
  const { seen } = open(750);
  await settle();
  assert.deepEqual(tags.map((tag) => tag.src), ['https://js.stripe.com/endive/stripe.js']);
  assert.deepEqual(asked, []);
  await scriptLoads();
  assert.deepEqual(asked, [{ url: '/api/support', method: 'POST', body: { amountPence: 750 } }]);
  assert.deepEqual([forms[0].key, forms[0].secret, forms[0].on], ['pk_test_x', 'cs_1_secret', 'the cream part']);
  assert.deepEqual(seen, [['ready']]);
  mock.timers.tick(60_000);
  assert.deepEqual(seen, [['ready']], 'a form being filled in is never taken away');
  forms[0].onComplete();
  assert.deepEqual(seen.at(-1), ['paid']);
});

test('opened again: the same script, a new Checkout, and the old form destroyed first', async () => {
  const first = open();
  await settle();
  first.close(); // while the script is still loading
  const second = open(1000);
  await settle();
  assert.equal(tags.length, 1);
  await scriptLoads();
  assert.deepEqual([first.seen, second.seen], [[], [['ready']]]);
  second.close();
  assert.equal(forms[0].gone, true);
  const third = open(300);
  await settle();
  assert.equal(tags.length, 1);
  assert.deepEqual(third.seen, [['ready']]);
  assert.deepEqual(asked.map((call) => call.body.amountPence), [1000, 300]);
});

test('closed while Stripe is making the form: it never appears, and the next waits for it to go', async () => {
  let made;
  whenMade = new Promise((resolve) => { made = resolve; });
  const first = open();
  await settle();
  await scriptLoads();
  first.close();
  const second = open();
  await settle();
  assert.equal(forms.length, 1);
  made();
  await settle();
  assert.deepEqual([forms[0].gone, forms[0].on, first.seen], [true, null, []]);
  assert.deepEqual([forms.length, second.seen], [2, [['ready']]]);
});

test('closed while our own call is out: the call is dropped, Stripe is never asked, and opening again works', async () => {
  const working = answer;
  // Dropped at once, or answered all the same.
  for (const late of [(signal, resolve, reject) => reject(signal.reason), (signal, resolve) => resolve(Response.json({ clientSecret: 'cs_late' }))]) {
    let signal;
    answer = (options) => new Promise((resolve, reject) => {
      signal = options.signal;
      signal.addEventListener('abort', () => late(signal, resolve, reject));
    });
    const { seen, close } = open();
    await settle();
    if (!globalThis.Stripe) await scriptLoads();
    close();
    await settle();
    assert.equal(signal.aborted, true);
    mock.timers.tick(60_000);
    assert.deepEqual([seen, forms], [[], []]);

    answer = working;
    const again = open();
    await settle();
    assert.deepEqual([again.seen, forms.map((form) => form.secret)], [[['ready']], ['cs_1_secret']]);
    again.close();
    forms = [];
  }
});

test('refused, or the connection drops: Stripe is never asked, and trying again works', async () => {
  const working = answer;
  for (const bad of [async () => Response.json({ error: 'Too many attempts.' }, { status: 429 }), async () => { throw new TypeError('Failed to fetch'); }]) {
    answer = bad;
    const first = open();
    await settle();
    if (!globalThis.Stripe) await scriptLoads();
    assert.equal(first.seen[0][0], 'fail');
    assert.deepEqual(forms, []);

    answer = working;
    const again = open();
    await settle();
    assert.deepEqual([again.seen, forms.length], [[['ready']], 1]);
    again.close();
    forms = [];
  }
});

test('20 seconds in all: our API’s share of them counts', async () => {
  answer = () => new Promise(() => {});
  const { seen } = open();
  await settle();
  await scriptLoads();
  mock.timers.tick(20_000);
  await settle();
  assert.deepEqual([seen, forms], [[['fail', undefined]], []]);
});

test('the script fails: “didn’t load”, and trying again really loads it again', async () => {
  const first = open();
  await settle();
  tags[0].onerror();
  await settle();
  assert.deepEqual(first.seen, [['fail', undefined]]);
  assert.equal(tags.length, 0);
  const again = open();
  await settle();
  assert.equal(tags.length, 1);
  await scriptLoads();
  assert.deepEqual(again.seen, [['ready']]);
});

test('a script that fails after the window closed isn’t kept for the next one', async () => {
  const first = open();
  await settle();
  first.close();
  tags[0].onerror();
  await settle();
  const next = open();
  await settle();
  await scriptLoads();
  assert.deepEqual([first.seen, next.seen], [[], [['ready']]]);
});

test('20 seconds without a form: “didn’t load”, whichever part is slow, and a late one stays away', async () => {
  const slowScript = open();
  await settle();
  const late = tags[0];
  mock.timers.tick(19_999);
  assert.deepEqual(slowScript.seen, []);
  mock.timers.tick(1);
  assert.deepEqual(slowScript.seen, [['fail', undefined]]);
  const again = open();
  await settle();
  assert.equal(tags.length, 1);
  assert.notEqual(tags[0], late);
  late.onerror(); // the old one's answer changes nothing for the new one
  await settle();
  await scriptLoads();
  assert.deepEqual(again.seen, [['ready']]);
  again.close();

  let made;
  whenMade = new Promise((resolve) => { made = resolve; });
  const slowForm = open();
  await settle();
  mock.timers.tick(20_000);
  made();
  await settle();
  assert.deepEqual(slowForm.seen, [['fail', undefined]]);
  assert.deepEqual([forms.at(-1).gone, forms.at(-1).on], [true, null]);
});

test('already a supporter: the page is told, and it isn’t a failure', async () => {
  answer = async () => Response.json({ error: 'You’re already a supporter.', code: 'already_supporter' }, { status: 409 });
  const { seen } = open();
  await settle();
  await scriptLoads();
  assert.deepEqual([seen, forms], [[['already']], []]);
});

test('refused in our own words: those are shown; a plain failure keeps the usual ones', async () => {
  const refused = async (status, body) => {
    answer = async () => Response.json(body, { status });
    const { seen } = open();
    await settle();
    if (!globalThis.Stripe) await scriptLoads();
    return seen;
  };
  const slow = 'Too many attempts. Please wait a minute and try again.';
  assert.deepEqual(await refused(429, { error: slow }), [['fail', slow]]);
  assert.deepEqual(await refused(503, { error: 'Couldn’t reach Stripe just now. Please try again.' }), [['fail', 'Couldn’t reach Stripe just now. Please try again.']]);
  assert.deepEqual(await refused(500, { error: 'Something went wrong.' }), [['fail', undefined]]);
  answer = async () => new Response('<html>', { status: 502 });
  const { seen } = open();
  await settle();
  assert.deepEqual(seen, [['fail', undefined]]);
});

test('the window: our heading with the amount, a close button, and loading to start with', async () => {
  const { default: PayWindow } = await load('components/support/PayWindow.js');
  const markup = renderToStaticMarkup(createElement(PayWindow, { amountPence: 750, publishableKey: 'pk_test_x', onClose() {} }));
  assert.match(markup, /<dialog[^>]*aria-labelledby="([^"]+)".*<h2 id="\1">Chip in £7\.50 a month<\/h2>/);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, /Loading the payment form/);
  assert.doesNotMatch(markup, /didn’t load|<script/);
});

test('our calls: the reply, or the words and code of a refusal', async () => {
  const { askSupport } = await load('components/support/askSupport.js');
  answer = async () => Response.json({ support: null });
  assert.deepEqual(await askSupport('PATCH', '', { shown: false }), { support: null });
  assert.deepEqual(asked, [{ url: '/api/support', method: 'PATCH', body: { shown: false } }]);
  answer = async () => Response.json({ error: 'Your support is ending.', code: 'ending' }, { status: 409 });
  await assert.rejects(askSupport('PATCH', '', { amountPence: 600 }), { message: 'Your support is ending.', code: 'ending', status: 409 });
});
