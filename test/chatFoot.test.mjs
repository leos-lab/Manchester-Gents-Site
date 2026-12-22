// The website chat keeping to its newest message (lib/chatFoot.js), with a
// stand-in list that scrolls as a browser's does: the scroll event comes
// after, and a photo that loads makes the list longer without moving it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatFoot } from '../lib/chatFoot.js';

function chat({ height = 3000, smooth = false } = {}) {
  const c = { clock: 10_000, timers: [], newest: true, finding: false, looks: 0, still: null };
  let top = 0;
  const el = {
    clientHeight: 800,
    scrollHeight: height,
    get scrollTop() {
      return top;
    },
    set scrollTop(to) {
      top = Math.max(0, Math.min(to, el.scrollHeight - el.clientHeight));
      c.heading = null; // ends a smooth scroll
    },
    // Smooth: on its way until the test moves it.
    scrollTo: ({ top: to }) => (c.heading = to)
  };
  c.el = el;
  c.foot = chatFoot({
    list: () => el,
    newest: () => c.newest,
    finding: () => c.finding,
    smooth: () => smooth,
    whenStill: (_, done) => ((c.still = done), () => (c.still = null)),
    onLook: () => (c.looks += 1),
    now: () => c.clock,
    setTimer: (fn, ms) => (c.timers.push({ fn, at: c.clock + ms }), c.timers.at(-1)),
    clearTimer: (timer) => (c.timers = c.timers.filter((x) => x !== timer))
  });
  c.end = () => el.scrollHeight - top - el.clientHeight;
  c.pass = (ms) => {
    c.clock += ms;
    const due = c.timers.filter((x) => x.at <= c.clock);
    c.timers = c.timers.filter((x) => x.at > c.clock);
    due.forEach((x) => x.fn());
  };
  c.photo = (by = 315) => {
    el.scrollHeight += by;
    c.foot.loaded();
  };
  // The member's own: a wheel, a finger.
  c.scrollBy = (by) => {
    if (by < 0) c.foot.moved();
    el.scrollTop = top + by;
    c.foot.scrolled();
  };
  c.foot.put();
  c.foot.scrolled();
  return c;
}
const farBack = (options) => {
  const c = chat(options);
  c.scrollBy(-1500);
  c.pass(2000);
  return c;
};

test('U1: put at the end just after a resize, it follows the photos that load later', () => {
  const c = farBack();
  c.foot.resized(); // Search closes beside the chat
  c.pass(200);
  c.el.scrollHeight = 4000; // the newest page, in place of the old one
  c.foot.put();
  c.foot.scrolled(); // within the moment that scrolls may be the browser's own
  for (let i = 0; i < 4; i += 1) {
    c.pass(100);
    c.photo();
    assert.equal(c.end(), 0);
  }
});

test('a photo that takes its size before the scroll event has come', () => {
  for (const before of [2000, 9000]) {
    const c = farBack({ height: before });
    c.el.scrollHeight = 4000;
    c.foot.put();
    c.el.scrollHeight += 315;
    c.foot.scrolled();
    assert.equal(c.end(), 0, `from a list ${before} high`);
  }
});

test('scrolled away meanwhile: left alone, even just after a resize or as a photo loads', () => {
  for (const by of [-600, -60]) {
    const c = farBack();
    c.foot.resized();
    c.foot.put();
    c.foot.scrolled();
    c.pass(100);
    c.scrollBy(by);
    const { scrollTop } = c.el;
    for (let i = 0; i < 5; i += 1) {
      c.pass(200);
      c.photo();
    }
    assert.equal(c.el.scrollTop, scrollTop, `${by}`);
  }
  // The start of a wheel's scroll, still within what counts as the end.
  const c = chat();
  c.scrollBy(-10);
  c.photo();
  assert.equal(c.end(), 325);
  c.scrollBy(-90);
  c.pass(1000);
  assert.equal(c.end(), 415);
});

test('a nudge that moves nothing: it still ends at the newest', () => {
  const c = chat();
  c.foot.moved();
  c.photo();
  c.pass(1000);
  assert.equal(c.end(), 0);
});

test('a resize alone isn’t leaving the end: the browser’s own scrolls don’t count', () => {
  const c = chat();
  c.el.clientHeight = 400; // the keyboard
  c.foot.resized();
  assert.equal(c.end(), 0);
  c.el.scrollHeight += 200; // the layout settles late
  c.el.scrollTop -= 30;
  c.foot.scrolled();
  c.pass(350);
  assert.deepEqual([c.end(), c.looks], [0, 1]);
});

test('further back: nothing moves it, whatever loads or resizes', () => {
  const c = farBack();
  const { scrollTop } = c.el;
  c.photo();
  c.foot.resized();
  c.pass(400);
  assert.equal(c.el.scrollTop, scrollTop);
  assert.equal(c.foot.near(), false);
  // Nor at the end of what's loaded, short of the newest.
  c.newest = false;
  c.el.scrollTop = c.el.scrollHeight;
  c.foot.scrolled();
  c.photo();
  assert.equal(c.end(), 315);
});

test('stopped at the end of what’s loaded, and the last page comes in below: it stays where it is', () => {
  const lastPage = (by) => {
    const c = farBack();
    c.newest = false;
    c.scrollBy(1500);
    assert.equal(c.end(), 0);
    c.el.scrollHeight += by; // moves nothing, so no scroll event
    c.newest = true;
    c.foot.landed();
    return c;
  };
  const c = lastPage(1400);
  const { scrollTop } = c.el;
  c.photo();
  c.foot.resized();
  c.pass(400);
  assert.deepEqual([c.el.scrollTop, c.foot.near()], [scrollTop, false]);
  // Nothing more after all: that was the end, and it's kept to.
  const d = lastPage(0);
  d.photo();
  assert.equal(d.end(), 0);
  // Opened afresh at the newest instead ("latest messages", a message sent).
  const e = farBack();
  e.newest = true;
  e.el.scrollHeight = 5000;
  e.foot.put();
  e.foot.landed();
  e.photo();
  assert.equal(e.end(), 0);
});

test('scrolling smoothly to the newest: photos that load on the way move where it’s going', () => {
  const c = farBack({ smooth: true });
  c.foot.go();
  assert.equal(c.heading, 3000);
  c.foot.scrolled();
  c.photo();
  assert.equal(c.heading, 3315);
  assert.equal(c.foot.near(), true, 'a message that comes on the way is gone to as well');
  // It stopped short (a page went in above, say): put there.
  c.still();
  assert.equal(c.end(), 0);
  c.photo();
  assert.equal(c.end(), 0);
});

test('scrolling smoothly to the newest, and the member scrolls back up: it’s over', () => {
  const c = farBack({ smooth: true });
  c.foot.go();
  // Chromium carries on to the end through a wheel's scroll, unless it's stopped.
  assert.equal(c.heading, 3000);
  c.foot.moved();
  assert.equal(c.heading, null);
  c.scrollBy(-100);
  const { scrollTop } = c.el;
  assert.equal(c.still, null);
  c.pass(1000);
  c.photo();
  assert.deepEqual([c.el.scrollTop, c.heading], [scrollTop, null]);
});

test('a jump to a message from the end, just after a resize: photos don’t pull it back', () => {
  const c = chat();
  c.foot.resized();
  c.foot.left();
  c.el.scrollTop -= 900;
  c.foot.scrolled();
  c.photo();
  assert.equal(c.end(), 1215);
  // A smooth one starts slowly: its first steps are still near the end.
  const slow = chat();
  slow.foot.resized();
  slow.foot.left();
  slow.el.scrollTop -= 2;
  slow.foot.scrolled();
  slow.pass(350);
  slow.photo();
  assert.equal(slow.end(), 317);
  // One that's at the end anyway: there, it follows again.
  const d = chat();
  d.foot.left();
  d.foot.landed();
  d.photo();
  assert.equal(d.end(), 0);
});

test('while a message is being found, a scroll as the list grows moves nothing', () => {
  const c = chat();
  c.finding = true;
  c.el.scrollHeight += 315;
  c.foot.scrolled();
  assert.equal(c.end(), 315);
});

test('the chat has closed: nothing more happens', () => {
  const c = chat();
  c.foot.resized();
  c.foot.stop();
  c.pass(1000);
  assert.equal(c.looks, 0);
});
