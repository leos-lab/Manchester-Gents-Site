// The supporter's panel and cancelling, clicked through (npm run test:unit): the
// real page and profile section under the real React, on a stand-in page with a
// keyboard focus. Our own API is a stand-in too, and Stripe isn't here at all.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { act, createElement, startTransition, use, useState } from 'react';
import { load } from './helpers/site.mjs';

// ---------- The stand-in page: as much of one as React needs ----------

class PageNode {
  childNodes = [];
  parentNode = null;
  constructor(nodeType, nodeName) {
    Object.assign(this, { nodeType, nodeName, ownerDocument: globalThis.document });
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes.at(-1) || null; }
  get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] || null; }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((node) => node.textContent).join(''); }
  set textContent(text) {
    [...this.childNodes].forEach((node) => this.removeChild(node));
    if (text) this.appendChild(document.createTextNode(text));
  }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, before) {
    node.parentNode?.removeChild(node);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node) {
    this.childNodes.splice(this.childNodes.indexOf(node), 1);
    node.parentNode = null;
    // As in a browser: what's gone can't have the keyboard.
    if (node.contains(document.activeElement)) document.activeElement = document.body;
    return node;
  }
  contains(node) {
    for (let at = node; at; at = at.parentNode) if (at === this) return true;
    return false;
  }
}

class PageElement extends PageNode {
  attributes = {};
  listeners = [];
  focused = 0; // times it took the keyboard
  style = { setProperty() {} };
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  constructor(name) {
    super(1, name.toUpperCase());
    this.tagName = this.nodeName;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  addEventListener(type, run, options) { this.listeners.push({ type, run, capture: options === true || Boolean(options?.capture) }); }
  removeEventListener() {}
  focus() {
    if (!document.body.contains(this) || document.activeElement === this) return;
    if (!['BUTTON', 'A', 'INPUT'].includes(this.tagName) && !this.hasAttribute('tabindex')) return;
    document.activeElement = this;
    this.focused += 1;
  }
}

globalThis.window = globalThis;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.HTMLIFrameElement = class {};
globalThis.document = Object.assign(new PageNode(9, '#document'), {
  defaultView: globalThis,
  createElement: (name) => new PageElement(name),
  createElementNS: (_, name) => new PageElement(name),
  createTextNode: (text) => Object.assign(new PageNode(3, '#text'), { nodeValue: text }),
  addEventListener() {},
  removeEventListener() {}
});
document.ownerDocument = null;
document.documentElement = document.appendChild(new PageElement('html'));
document.body = document.documentElement.appendChild(new PageElement('body'));
document.activeElement = document.body;
let pageListeners = []; // the window's own, such as "pageshow"
globalThis.addEventListener = (type, run) => pageListeners.push({ type, run });
globalThis.removeEventListener = (type, run) => { pageListeners = pageListeners.filter((each) => each.type !== type || each.run !== run); };
globalThis.location = { assign: (url) => { went = url; } };

const { createRoot } = await import('react-dom/client');

// ---------- The site around it ----------

const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
register(
  stand(`
    const router = ${JSON.stringify(stand('const router = { refresh: () => globalThis.__refresh() }; export const useRouter = () => router;'))};
    // The page's top and bottom, which have nothing to do with it.
    const nothing = ${JSON.stringify(stand('export default () => null;'))};
    export async function resolve(specifier, context, next) {
      if (specifier === 'next/navigation') return { url: router, shortCircuit: true };
      if (['@/components/NavBar', '@/components/Footer'].includes(specifier)) return { url: nothing, shortCircuit: true };
      return next(specifier, context);
    }`),
  import.meta.url
);
const { default: SupportPage } = await load('app/support-the-club/SupportPage.js');
const { default: SupportSection } = await load('components/profile/SupportSection.js');
const { runningCosts } = await load('lib/support/costs.js');

const board = { count: 0, named: [], quiet: 0, summary: { line: '', showTotal: false, covered: false, fraction: 0 }, costs: runningCosts(new Date('2027-01-20')) };
const PLACES = {
  'the page': (support) => createElement(SupportPage, { board, support, me: { name: 'Mo', avatarUrl: null }, publishableKey: 'pk_test_x' }),
  'the profile': (support) => createElement(SupportSection, { support, name: 'Mo', avatarUrl: null })
};

let asked; // what our API was asked
let went; // the page they were sent to
let refreshes; // the refreshed pages on their way: call one with what the server says now
let root;

beforeEach(async () => {
  asked = [];
  refreshes = [];
  went = null;
});

// As Next's router does it: the old page stays until the new one is here.
function Site({ place, start }) {
  const [support, setSupport] = useState(start);
  globalThis.__refresh = () => {
    let arrive;
    const coming = new Promise((resolve) => { arrive = resolve; });
    refreshes.push(arrive);
    startTransition(() => setSupport(coming));
  };
  return PLACES[place](typeof support?.then === 'function' ? use(support) : support);
}
async function open(support, place = 'the page') {
  if (root) await act(async () => root.unmount());
  document.body.textContent = '';
  document.activeElement = document.body;
  const container = document.body.appendChild(new PageElement('div'));
  root = createRoot(container);
  await act(async () => root.render(createElement(Site, { place, start: support })));
}
const arrive = (support) => act(async () => refreshes.pop()(support));
// Something else on the page asks for a fresh one, as saving your profile does.
const refreshElsewhere = () => act(async () => globalThis.__refresh());
// The browser brings the page back as it was. Next's own listener runs after ours,
// and throws away any refresh asked for by then.
const comesBack = () =>
  act(async () => {
    const before = refreshes.length;
    pageListeners.forEach(({ type, run }) => type === 'pageshow' && run({ persisted: true }));
    refreshes.length = before;
    await new Promise((done) => setTimeout(done, 5));
  });

const all = (node = document.body) => [node, ...node.childNodes.flatMap(all)];
const elements = () => all().filter((node) => node.nodeType === 1);
const text = () => elements().filter((el) => el.childNodes.some((node) => node.nodeType === 3)).map((el) => el.textContent).join('\n');
const saying = (words) => elements().find((el) => el.textContent === words && el.childNodes.every((node) => node.nodeType === 3));
const shows = (...lines) => lines.forEach((line) => assert.ok(text().includes(line), `shows “${line}”`));
const hides = (...lines) => lines.forEach((line) => assert.ok(!text().includes(line), `doesn’t show “${line}”`));
const focus = () => document.activeElement.textContent;
const button = (label) => elements().find((el) => el.tagName === 'BUTTON' && [el.textContent, el.getAttribute('aria-label')].includes(label));

function fire(target, type, extra) {
  const event = { type, target, bubbles: true, cancelable: true, timeStamp: Date.now(), preventDefault() {}, stopPropagation() {}, ...extra };
  globalThis.event = event;
  const { listeners } = document.body.firstChild;
  for (const capture of [true, false]) for (const each of listeners) if (each.type === type && each.capture === capture) each.run(event);
  globalThis.event = undefined;
}
// By keyboard or mouse: it takes the focus, and its click sends its form.
const press = (label) =>
  act(async () => {
    const pressed = button(label);
    assert.ok(pressed, `there’s a “${label}” button`);
    pressed.focus();
    fire(pressed, 'click');
    if (pressed.getAttribute('type') !== 'submit') return;
    let form = pressed;
    while (form.tagName !== 'FORM') form = form.parentNode;
    fire(form, 'submit');
  });
const escape = () => act(async () => fire(document.activeElement, 'keydown', { key: 'Escape' }));

// What our API answers next. Held back until the test lets it go, if asked.
const api = (reply, status = 200) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async (url, { method, body }) => {
    asked.push({ url, method, body: body && JSON.parse(body) });
    if (api.hold) await held;
    if (reply instanceof Error) throw reply;
    return Response.json(reply, { status });
  };
  return () => act(async () => release());
};
beforeEach(() => { api.hold = false; });
const refused = (code) => api({ error: 'The server’s own words.', code }, 409);

const JAN = '2027-01-14T12:00:00.000Z';
const FEB = '2027-02-14T12:00:00.000Z';
const MARCH = '2027-03-14T12:00:00.000Z';
const active = { state: 'active', amountPence: 499, since: JAN, nextPayment: FEB, endsAt: null, refundable: false, shown: true };
const young = { ...active, refundable: true }; // in their first 14 days
const failed = { ...active, state: 'failed', nextPayment: null };
const ending = { ...active, state: 'ending', nextPayment: null, endsAt: FEB };

const STEP = 'Cancel your support?';
const LATER = 'It’ll end on 14 February, and your badge stays until then. You won’t be charged again.';
const FAILED = 'It’ll end straight away, and so will your badge. We won’t try your card again.';
const RENEWAL = 'This month’s payment won’t be taken, and your support ends today. So does your badge.';
const REFUND = 'You’re in your first 14 days, so we’ll refund everything you’ve paid. Your support ends today, and so does your badge. You won’t be charged again.';
const NOT_NOW = 'You’re not a supporter at the moment.';
const thanks = (words) => `${words} Thank you for everything you’ve put in.`;
const ENDED = thanks('Your support has ended, and we won’t try your card again.');

// The step is open, with the keyboard on its heading and the line read out with it.
function asks(line) {
  shows(line);
  assert.equal(focus(), STEP);
  assert.equal(document.activeElement.getAttribute('tabindex'), '-1');
  assert.equal(document.activeElement.getAttribute('aria-describedby'), saying(line).getAttribute('id'));
}

// ---------- The buttons ----------

test('the buttons for each state, and the small link under them', async () => {
  const LABELS = ['Change amount', 'Change your mind', 'Update your card', 'Card and payments', 'Cancel my support', 'Manage or cancel'];
  const rows = [
    [active, ['Change amount', 'Card and payments', 'Cancel my support']],
    [failed, ['Update your card', 'Cancel my support']],
    [{ ...failed, endsAt: FEB }, ['Update your card', 'Cancel my support']],
    [ending, ['Change your mind', 'Card and payments']]
  ];
  for (const place of Object.keys(PLACES)) {
    for (const [support, labels] of rows) {
      await open(support, place);
      const buttons = elements().filter((el) => el.tagName === 'BUTTON' && LABELS.includes(el.textContent));
      assert.deepEqual(buttons.map((el) => el.textContent), labels, `${place}, ${support.state}`);
      assert.deepEqual(buttons.filter((el) => el.getAttribute('class').includes('gold')).map((el) => el.textContent), support.state === 'failed' ? ['Update your card'] : []);
    }
  }
});

test('“Card and payments” and “Update your card” open Stripe’s page, once', async () => {
  for (const [support, label] of [[active, 'Card and payments'], [ending, 'Card and payments'], [failed, 'Update your card']]) {
    await open(support);
    asked = [];
    api({ url: 'https://billing.stripe.test/me' });
    await press(label);
    assert.equal(went, 'https://billing.stripe.test/me');
    await press('Opening Stripe…');
    assert.deepEqual(asked, [{ url: '/api/support/portal', method: 'POST', body: undefined }]);
  }
});

// ---------- The step ----------

test('the step: in the link’s place, one line that’s true, two buttons alike, and nothing sent yet', async () => {
  for (const [place, heading] of [['the page', 'H3'], ['the profile', 'H4']]) {
    for (const [support, line] of [[active, LATER], [failed, FAILED], [{ ...failed, endsAt: FEB }, FAILED]]) {
      await open(support, place);
      hides(STEP);
      await press('Cancel my support');
      asks(line);
      assert.equal(document.activeElement.tagName, heading);
      const both = elements().filter((el) => ['Cancel my support', 'Keep it going'].includes(el.textContent) && el.tagName === 'BUTTON');
      assert.deepEqual(both.map((el) => el.textContent), ['Cancel my support', 'Keep it going'], 'the link has gone');
      assert.equal(both[0].getAttribute('class'), both[1].getAttribute('class'));
      assert.deepEqual(asked, []);
    }
  }
});

test('cancelling sends what they agreed to, once however often it’s pressed', async () => {
  for (const [support, now] of [[active, false], [failed, true], [{ ...failed, endsAt: FEB }, true]]) {
    await open(support);
    asked = [];
    api.hold = true;
    const answer = api({ support: ending, payment: null });
    await press('Cancel my support');
    await press('Cancel my support');
    await press('One moment…');
    // Too late to say otherwise.
    await press('Keep it going');
    await escape();
    if (support === active) await press('Change amount');
    shows(STEP);
    hides('Choose what feels right');
    await answer();
    assert.deepEqual(asked, [{ url: '/api/support', method: 'PATCH', body: { ending: true, now } }]);
  }
});

test('“Keep it going” and Escape close the step, and the keyboard is back on the link', async () => {
  for (const close of [() => press('Keep it going'), escape]) {
    await open(active);
    await press('Cancel my support');
    await close();
    hides(STEP);
    assert.equal(focus(), 'Cancel my support');
    assert.deepEqual(asked, []);
  }
});

test('the step and the amounts are never open together', async () => {
  await open(active);
  await press('Change amount');
  shows('Choose what feels right');
  await press('Cancel my support');
  hides('Choose what feels right');
  assert.equal(button('Change amount').getAttribute('aria-expanded'), 'false');
  await press('Change amount');
  shows('Choose what feels right');
  hides(STEP);
  assert.ok(button('Cancel my support'), 'the link is back');
});

test('it didn’t work: the step stays open with the error, nothing else changes, and trying again works', async () => {
  const problems = [
    [() => api({ error: 'Couldn’t reach Stripe just now. Please try again.' }, 503), 'Couldn’t reach Stripe just now. Please try again.'],
    [() => api(new TypeError('Failed to fetch')), 'Couldn’t reach the site. Check your connection and try again.']
  ];
  for (const [goesWrong, words] of problems) {
    await open(active);
    refreshes = [];
    await press('Cancel my support');
    goesWrong();
    await press('Cancel my support');
    shows(STEP, LATER, 'You’re a supporter.');
    assert.equal(saying(words).getAttribute('role'), 'alert');
    assert.equal(focus(), 'Cancel my support');
    assert.equal(refreshes.length, 0);
    api({ support: ending, payment: null });
    await press('Cancel my support');
    shows('Your support is ending.');
    hides(words);
  }
});

// ---------- It isn't as the page has it ----------

test('refused because it would end today: the new line is asked about, and only then sent as agreed', async () => {
  for (const [code, line, fresh] of [['ends_now_renewal', RENEWAL, { ...active, nextPayment: MARCH }], ['ends_now_failed', FAILED, failed]]) {
    await open(active);
    asked = [];
    await press('Cancel my support');
    refused(code);
    await press('Cancel my support');
    hides('The server’s own words.');
    // Until the fresh page is here, nothing can be agreed to.
    await press('One moment…');
    assert.equal(asked.length, 1);
    await arrive(fresh);
    asks(line);
    hides(LATER);
    api({ support: null, payment: null });
    await press('Cancel my support');
    assert.deepEqual(asked.map((call) => call.body), [{ ending: true, now: false }, { ending: true, now: true }]);
  }
});

test('the first 14 days: the refund is promised before they agree, in the line and on the button', async () => {
  for (const [payment, words] of [
    ['refunded', 'Your support has ended, and we’ve refunded you in full.'],
    ['refund_due', 'Your support has ended, and we’ll refund you in full.'],
    ['refund_failed', 'We couldn’t refund you automatically, so we’ll sort it out']
  ]) {
    await open(young);
    asked = [];
    await press('Cancel my support');
    asks(REFUND);
    api({ support: null, payment });
    await press('Cancel and refund me');
    assert.deepEqual(asked.map((call) => call.body), [{ ending: true, now: true, refund: true }]);
    shows(words, 'Thank you for giving it a go.');
    hides(STEP);
  }
});

test('the 14 days run out, or haven’t after all, with the page open: asked again with what’s true', async () => {
  for (const [start, fresh, code, first, line, button, body] of [
    [young, active, 'ends_later', 'Cancel and refund me', LATER, 'Cancel my support', { ending: true, now: false }],
    // With two, our row's own can look refundable while the other isn't.
    [young, young, 'ends_later', 'Cancel and refund me', LATER, 'Cancel my support', { ending: true, now: false }],
    [active, young, 'ends_now_refund', 'Cancel my support', REFUND, 'Cancel and refund me', { ending: true, now: true, refund: true }]
  ]) {
    await open(start);
    await press('Cancel my support');
    refused(code);
    await press(first);
    await arrive(fresh);
    asks(line);
    api({ support: ending, payment: null });
    await press(button);
    assert.deepEqual(asked.at(-1).body, body);
  }
});

test('refused because it wouldn’t end today: the first line, with the page’s fresh date', async () => {
  await open(failed);
  await press('Cancel my support');
  refused('ends_later');
  await press('Cancel my support');
  shows(FAILED);
  await press('One moment…');
  assert.equal(asked.length, 1, 'the button waits for the date');
  await arrive({ ...active, nextPayment: MARCH });
  asks('It’ll end on 14 March, and your badge stays until then. You won’t be charged again.');
  hides(FAILED);
  api({ support: { ...ending, endsAt: MARCH }, payment: null });
  await press('Cancel my support');
  assert.deepEqual(asked.at(-1).body, { ending: true, now: false });
  shows('It ends on 14 March');
});

test('from “ends today” back to “ends on…”: the old line never has a button that works', async () => {
  await open(active);
  await press('Cancel my support');
  refused('ends_now_renewal');
  await press('Cancel my support');
  await arrive(active);
  refused('ends_later');
  await press('Cancel my support');
  await press('One moment…');
  assert.equal(asked.length, 2);
  await arrive({ ...active, nextPayment: MARCH });
  asks('It’ll end on 14 March, and your badge stays until then. You won’t be charged again.');
  // Then the payment fails: there's no date to give any more.
  await refreshElsewhere();
  await arrive(failed);
  shows(FAILED);
  hides('It’ll end on');
});

test('closed and opened again after a refusal: it starts from what the page says', async () => {
  await open(active);
  await press('Cancel my support');
  refused('ends_now_renewal');
  await press('Cancel my support');
  await arrive(active);
  await press('Keep it going');
  await press('Cancel my support');
  asks(LATER);
});

test('it was already ending: the step goes, and the keyboard is on “Change your mind”', async () => {
  await open(failed);
  await press('Cancel my support');
  refused('ends_later');
  await press('Cancel my support');
  await arrive(ending);
  hides(STEP);
  assert.equal(focus(), 'Change your mind');
  api({ support: active });
  await press('Change your mind');
  hides(STEP);
});

test('back with the Back button: the step’s button waits for the fresh page', async () => {
  await open(active);
  await press('Cancel my support');
  api({ support: ending, payment: null });
  await comesBack();
  await press('One moment…');
  assert.equal(asked.length, 0);
  await arrive({ ...active, nextPayment: MARCH });
  shows('It’ll end on 14 March');
  await press('Cancel my support');
  assert.equal(asked.length, 1);
});

// ---------- Our API's answer, and the page's own ----------

const SWITCH = 'Show that I’m a supporter';
const isShown = () => button(SWITCH).getAttribute('aria-checked');

test('after a change, a later page is the newer one: its date, and that it’s ending or over', async () => {
  const later = {
    'another date': [{ ...active, nextPayment: MARCH }, async () => {
      shows('is on 14 March.', 'It’ll end on 14 March, and your badge stays until then. You won’t be charged again.');
      hides('14 February');
    }],
    'ending': [{ ...ending, endsAt: MARCH }, async () => {
      shows('Your support is ending.', 'It ends on 14 March');
      hides(STEP);
      assert.equal(focus(), 'Change your mind');
    }],
    'over': [null, async () => {
      shows('Chip in £4.99 a month');
      hides('You’re a supporter.', STEP);
    }]
  };
  for (const [what, [support, check]] of Object.entries(later)) {
    // Its own refresh may bring the same again, in a new object.
    for (const own of [{ ...active, shown: false }, { ...active }]) {
      await open(active);
      api({ support: { ...active, shown: false } });
      await press(SWITCH);
      await arrive(own);
      assert.equal(isShown(), 'false', `${what}: the page may be behind when it’s our own refresh`);
      await press('Cancel my support');
      await refreshElsewhere();
      await arrive(support);
      await check();
    }
  }
});

test('its own refresh says it’s over: that’s believed, and an old answer doesn’t come back if they join again', async () => {
  await open(active);
  api({ support: { ...active, shown: false } });
  await press(SWITCH);
  await arrive(null);
  shows('Chip in £4.99 a month');
  await refreshElsewhere();
  await arrive({ ...active, since: MARCH, nextPayment: MARCH });
  shows('Since March 2027.', 'is on 14 March.');
  assert.equal(isShown(), 'true');
});

test('two quick changes: the last answer stays, whichever page arrives first', async () => {
  const hidden = { ...active, shown: false };
  for (const order of [[0, 1], [1, 0]]) {
    await open(active);
    refreshes = [];
    api({ support: hidden });
    await press(SWITCH);
    api({ support: { ...hidden, amountPence: 1000 } });
    await press('Change amount');
    await press('Change to £4.99 a month');
    assert.equal(refreshes.length, 2);
    // Both made before the second change was.
    for (const i of order) {
      await act(async () => refreshes[i]({ ...hidden }));
      shows('Your next payment of £10 is');
      assert.equal(isShown(), 'false');
    }
    await refreshElsewhere();
    await arrive({ ...hidden, amountPence: 750 });
    shows('Your next payment of £7.50 is');
  }
});

test('a page asked for before the change doesn’t undo it', async () => {
  await open(active);
  await refreshElsewhere();
  const [before] = refreshes.splice(0);
  api({ support: { ...active, shown: false } });
  await press(SWITCH);
  await act(async () => before({ ...active }));
  assert.equal(isShown(), 'false');
  await arrive({ ...active, shown: false });
  assert.equal(isShown(), 'false');
});

test('a later page says it’s ending while the amounts are open: they go for good, and the keyboard isn’t taken from elsewhere', async () => {
  await open(active);
  await press('Change amount');
  button(SWITCH).focus();
  await refreshElsewhere();
  await arrive(ending);
  hides('Choose what feels right');
  assert.ok(document.activeElement === button(SWITCH));
  api({ support: active });
  await press('Change your mind');
  hides('Choose what feels right');
});

test('while something else is on its way: the step doesn’t open over an amount being saved, and its button looks as busy as it is', async () => {
  await open(active);
  api.hold = true;
  let answer = api({ error: 'Couldn’t reach Stripe just now. Please try again.' }, 503);
  await press('Change amount');
  await press('Change to £4.99 a month');
  await press('Cancel my support');
  hides(STEP);
  await answer();
  shows('Couldn’t reach Stripe just now. Please try again.');

  await press('Cancel my support');
  for (const [other, reply] of [[SWITCH, { support: active }], ['Card and payments', { url: 'https://billing.stripe.test/me' }]]) {
    api.hold = true;
    answer = api(reply);
    await press(other);
    asked = [];
    assert.equal(button('One moment…')?.getAttribute('aria-disabled'), 'true', other);
    await press('One moment…');
    assert.deepEqual(asked, []);
    await answer();
    if (other === SWITCH) await arrive(active);
  }
});

// ---------- Afterwards ----------

test('it ends later: “Your support is ending.”, with the keyboard on “Change your mind”', async () => {
  for (const place of Object.keys(PLACES)) {
    await open(active, place);
    await press('Cancel my support');
    api({ support: ending, payment: null });
    await press('Cancel my support');
    shows('Your support is ending.', 'It ends on 14 February, and your badge stays until then. You won’t be charged again. Thank you for everything you’ve put in.');
    hides(STEP);
    assert.equal(focus(), 'Change your mind');
    await arrive(ending);
    assert.equal(focus(), 'Change your mind');
  }
});

test('changing their mind: “Your support carries on. Thank you.”, until they do something else', async () => {
  await open(ending);
  api({ support: active });
  await press('Change your mind');
  assert.deepEqual(asked[0].body, { ending: false });
  shows('You’re a supporter.');
  assert.equal(saying('Your support carries on. Thank you.').getAttribute('role'), 'status');
  assert.equal(focus(), 'Change amount');
  await arrive(active);
  shows('Your support carries on. Thank you.');
  await press('Cancel my support');
  hides('Your support carries on.');
});

test('they change their mind, then cancel in another tab: it doesn’t say both', async () => {
  await open(ending);
  api({ support: active });
  await press('Change your mind');
  await arrive(active);
  shows('Your support carries on. Thank you.');
  await refreshElsewhere();
  await arrive(ending);
  shows('Your support is ending.');
  hides('Your support carries on.');
});

test('it ended at once: what became of the payment, above what non-supporters see, with the keyboard on it', async () => {
  const rows = {
    null: 'Your support has ended, and we won’t try your card again.',
    stopped: 'Your support has ended, and this month’s payment won’t be taken.',
    refunded: 'Your support has ended. This month’s payment had just gone through, so we’ve refunded it in full. It can take a few days to reach you.',
    refund_due: 'Your support has ended. If this month’s payment still goes through, we’ll refund it in full.',
    refund_failed:
      'Your support has ended. This month’s payment had just gone through, and we couldn’t refund it automatically. We’ll sort it out: email billing@manchestergents.com if it hasn’t reached you in a week.'
  };
  const offers = { 'the page': 'Chip in £4.99 a month', 'the profile': 'Support the club' };
  for (const [place, offer] of Object.entries(offers)) {
    for (const [payment, words] of Object.entries(rows)) {
      await open(failed, place);
      await press('Cancel my support');
      api({ support: null, payment: payment === 'null' ? null : payment });
      await press('Cancel my support');
      // Before the refresh: no old panel, and no gap.
      const line = saying(thanks(words));
      assert.ok(line, `${place}, ${payment}`);
      const order = elements();
      assert.ok(order.indexOf(line) < order.indexOf(saying(offer)));
      hides('You’re a supporter.', STEP);
      assert.ok(document.activeElement === line);

      await arrive(null);
      assert.ok(saying(thanks(words)) === line, 'the same line, not a new one');
      assert.ok(saying(offer));
      assert.deepEqual([document.activeElement === line, line.focused], [true, 1], 'it takes the keyboard once');
      assert.equal(line.getAttribute('role'), null, 'so it isn’t announced twice');
    }
  }
});

test('the page still has them as a supporter: the line stays, and the old panel doesn’t come back', async () => {
  await open(failed);
  await press('Cancel my support');
  api({ support: null, payment: null });
  await press('Cancel my support');
  await arrive(failed);
  shows(ENDED, 'Chip in £4.99 a month');
  hides('You’re a supporter.');
});

test('joining again clears it, for good', async () => {
  const again = { ...active, since: MARCH, nextPayment: '2027-04-14T12:00:00.000Z' };
  for (const between of [null, failed]) {
    await open(failed);
    await press('Cancel my support');
    api({ support: null, payment: null });
    await press('Cancel my support');
    await arrive(between);
    await refreshElsewhere();
    await arrive(again);
    shows('You’re a supporter.', 'Since March 2027.');
    hides('Your support has ended', 'Chip in £4.99 a month');
    // It ends some other way, later on.
    await refreshElsewhere();
    await arrive(null);
    shows('Chip in £4.99 a month');
    hides('Your support has ended');
  }
});

test('joined again elsewhere, and the browser brings this page back as it was: it asks for a fresh one', async () => {
  for (const place of Object.keys(PLACES)) {
    await open(failed, place);
    await press('Cancel my support');
    api({ support: null, payment: null });
    await press('Cancel my support');
    await arrive(null);
    refreshes = [];
    await comesBack();
    assert.equal(refreshes.length, 1);
    shows('Your support has ended');
    await arrive({ ...active, since: MARCH });
    shows('You’re a supporter.');
    hides('Your support has ended');
  }
});

// ---------- Not a supporter after all ----------

test('it turns out they’re not a supporter: one line says so and stays, with the keyboard on it', async () => {
  const none = () => refused('not_supporter');
  const ways = {
    'managing': [none, () => press('Card and payments')],
    'changing the amount': [none, () => press('Change amount'), () => press('Change to £4.99 a month')],
    'the change itself found it had ended': [() => api({ support: null }), () => press('Change amount'), () => press('Change to £4.99 a month')],
    'cancelling': [none, () => press('Cancel my support'), () => press('Cancel my support')]
  };
  for (const place of Object.keys(PLACES)) {
    for (const [way, [answer, ...steps]] of Object.entries(ways)) {
      await open(active, place);
      answer();
      for (const step of steps) await step();
      const line = saying(NOT_NOW);
      assert.ok(line, `${place}, ${way}`);
      hides('Your support has ended', 'You’re a supporter.');
      await arrive(null);
      assert.ok(saying(NOT_NOW) === line, 'the refreshed page doesn’t take it away');
      assert.deepEqual([document.activeElement === line, line.focused], [true, 1]);
    }
  }
});

test('their support is ending when they save an amount: the form closes, and stays closed if they change their mind', async () => {
  await open(active);
  await press('Change amount');
  refused('ending');
  await press('Change to £4.99 a month');
  await arrive(ending);
  hides('Choose what feels right');
  assert.equal(focus(), 'Change your mind');
  api({ support: active });
  await press('Change your mind');
  assert.ok(button('Change amount'));
  hides('Choose what feels right');
});
