// Stripe's payment form, for the window in PayWindow.js: loads its script, asks
// our API for a Checkout and puts the form in place. No React, so it can be
// tested in Node (test/supportWindow.test.mjs).
import { askSupport } from './askSupport';

const SCRIPT = 'https://js.stripe.com/endive/stripe.js';
const PATIENCE = 20_000;

let script = null; // { tag, ready }, once asked for
let stripe = null;
let making = null; // settles once the last form asked for is here, or gone

// Only when the window first opens, never with the page: it sets cookies. One
// tag, used again if the window is.
function loadScript() {
  if (!script) {
    const tag = document.createElement('script');
    const mine = { tag };
    mine.ready = new Promise((resolve, reject) => {
      tag.onload = () => (window.Stripe ? resolve() : reject(new Error('Stripe’s script has nothing in it.')));
      tag.onerror = () => reject(new Error('Stripe’s script didn’t load.'));
    });
    mine.ready.catch(() => forgetScript(mine));
    script = mine;
    tag.src = SCRIPT;
    document.head.append(tag);
  }
  return script.ready;
}

// So that trying again really loads it again.
function forgetScript(which) {
  if (!which || which !== script || window.Stripe) return;
  which.tag.remove();
  script = null;
}

// Opens the form in `place` and gives back how to close it. After closing,
// nothing here is called again, however late an answer comes.
//   onReady()     the form is in place
//   onFail(words) it couldn't be; `words` only if our API said why
//   onAlready()   they're a supporter already
//   onPaid()      they've paid
export function openPayForm({ amountPence, publishableKey, place, onReady, onFail, onAlready, onPaid }) {
  const calls = new AbortController();
  let closed = false;
  let form = null;

  const close = () => {
    closed = true;
    clearTimeout(timer);
    calls.abort();
    form?.destroy();
    form = null;
  };
  const fail = (words) => {
    if (closed) return;
    close();
    forgetScript(script);
    onFail(words);
  };
  const timer = setTimeout(() => fail(), PATIENCE);

  const refused = (error) => {
    if (closed) return;
    if (error.code === 'already_supporter') {
      close();
      onAlready();
      return;
    }
    // A 500 has no words worth showing, and a lost connection has none of ours.
    const ours = error.status < 500 || error.status === 503;
    fail((ours && error.message) || undefined);
  };

  const open = async () => {
    await loadScript();
    // Stripe allows one form at a time, and the last one may still be coming.
    await making;
    if (closed) return;
    // Our own call comes before Stripe's, not inside it: what Stripe does when
    // that fails isn't ours to know, and the next opening would wait for it.
    let clientSecret;
    try {
      ({ clientSecret } = await askSupport('POST', '', { amountPence }, calls.signal));
    } catch (error) {
      refused(error);
      return;
    }
    if (closed) return;
    stripe ??= window.Stripe(publishableKey);
    const coming = stripe.createEmbeddedCheckoutPage({ fetchClientSecret: async () => clientSecret, onComplete: onPaid });
    making = coming.then(
      (made) => {
        if (closed) made.destroy();
        else form = made;
      },
      () => {}
    );
    await coming;
    if (closed) return;
    form.mount(place);
    clearTimeout(timer);
    onReady();
  };
  open().catch(() => fail());

  return close;
}
