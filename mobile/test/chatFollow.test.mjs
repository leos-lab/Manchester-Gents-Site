import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START, seenNow } from '../src/lib/chatBelow.js';
import { AT_END, FOLLOWS, createFollow, grewBelow, keepPlace, newestKey } from '../src/lib/chatFollow.js';
import { lookBelow } from '../src/lib/chatLook.js';
import { addOlder, EMPTY_WINDOW, openLatest, receive } from '../src/lib/chatWindow.js';

// A stand-in for the app's list and the way ChatRoom.js uses it, on a clock.
// The native side does as React Native 0.88 does (RCTScrollViewComponentView
// and MaintainVisibleScrollPositionHelper): as a row goes in, it moves by the
// row's height, then scrolls to 0 if it was within the threshold before. The
// move ends a scroll that was on its way (Android), or that goes on to a place
// as much further from the foot (`carries`, which is what the iPhone showed).
// A scroll that ends says so (onMomentumScrollEnd), and so does one Android
// cuts off for the next (ReactScrollView's startFlingAnimator cancels it).
// JS hears of it later, and it hears of JS later.
const SCROLL_MS = 300;
const msg = (n, extra) => ({ id: `m${String(n).padStart(4, '0')}`, createdAt: new Date(Date.UTC(2026, 11, 22, 10, 0, n)).toISOString(), sender: { id: 'b' }, kind: 'TEXT', h: 47, ...extra });
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => msg(from + i));

function screen({ carries = false, mountMs = 8, eventMs = 8, throttle = 0, threshold, laysOut = true } = {}) {
  let now = 0;
  let jobs = [];
  const at = (ms, fn) => {
    const job = { t: now + ms, fn };
    jobs.push(job);
    return job;
  };
  // The native list.
  const native = { offset: 0, scroll: null, rows: range(1, 60), place: keepPlace({ live: true, sticks: true }), said: -Infinity };
  const say = (force) => {
    if (!force && now - native.said < throttle) return;
    native.said = now;
    const { offset } = native;
    at(eventMs, () => onScroll(offset));
  };
  const moveTo = (offset, force) => {
    native.offset = Math.max(0, offset);
    say(force);
  };
  const scrollEnded = () => {
    const { offset } = native;
    at(eventMs, () => {
      s.follow.touched(false);
      onScroll(offset);
    });
  };
  const cutOff = () => {
    if (!native.scroll) return;
    native.scroll = null;
    if (!carries) scrollEnded();
  };
  const scrollTo0 = () => {
    cutOff();
    if (native.offset !== 0) native.scroll = { from: native.offset, to: 0, start: now };
  };
  const tick = () => {
    if (native.scroll) {
      const part = Math.min(1, (now - native.scroll.start) / SCROLL_MS);
      const { from, to } = native.scroll;
      if (part === 1) native.scroll = null;
      moveTo(from + (to - from) * part, part === 1);
      if (part === 1) scrollEnded();
    }
  };
  const mount = (rows, place) => {
    const known = new Set(native.rows.map((m) => m.id));
    const grew = rows.filter((m) => !known.has(m.id) && m.id > native.rows.at(-1).id).reduce((sum, m) => sum + m.h, 0);
    native.rows = rows;
    native.place = place;
    if (laysOut) rows.filter((m) => !known.has(m.id)).forEach((m) => at(eventMs, () => s.follow.laid(m.id)));
    if (!grew) return;
    const was = native.offset;
    if (carries && native.scroll) native.scroll = { ...native.scroll, from: native.scroll.from + grew, to: native.scroll.to + grew };
    moveTo(was + grew, true);
    if (!carries) cutOff();
    if (was <= (native.place.autoscrollToTopThreshold ?? -1)) scrollTo0();
  };
  // ChatRoom.js.
  let w = openLatest(EMPTY_WINDOW, { messages: range(1, 60), hasOlder: true });
  let seen = seenNow(w, START, () => true);
  let count = { below: 0, shown: 0 };
  let offset = 0;
  const s = { native, reads: [], shown: [], scrolls: 0, follow: null };
  const place = () => (threshold === undefined ? keepPlace({ live: true, sticks: s.follow.sticks }) : { autoscrollToTopThreshold: threshold });
  const render = () => {
    // Once the handler's done, so after any scroll it asks for.
    at(1, () => {
      const rows = w.messages;
      const next = place();
      at(mountMs, () => mount(rows, next));
    });
  };
  const look = () => {
    count = lookBelow({ ...count, w, seen, myId: 'me', following: true, coming: s.follow.coming, sticks: s.follow.sticks, offset, viewable: new Set() });
    seen = count.seen;
    if (s.shown.at(-1) !== count.shown) s.shown.push(count.shown);
    // Read: the newest message must really be on screen by now.
    if (count.read) s.reads.push({ t: now, onScreen: native.offset <= AT_END && native.rows.at(-1).id === w.messages.at(-1).id });
  };
  const onScroll = (to) => {
    offset = to;
    s.follow.scrolled(to, { live: true });
    look();
  };
  s.follow = createFollow({
    scrollToFoot: () => {
      s.scrolls += 1;
      at(mountMs, scrollTo0);
    },
    onSticks: render,
    onSettled: look,
    setTimer: (fn, ms) => at(ms, fn),
    clearTimer: (job) => {
      jobs = jobs.filter((j) => j !== job);
    }
  });
  const change = (next) => {
    if (grewBelow(w, next)) s.follow.came(newestKey(next));
    w = next;
    render();
    look();
  };
  return Object.assign(s, {
    count: () => count.shown,
    scrollTo0: () => at(mountMs, scrollTo0),
    arrive: (n, extra) => change(receive(w, msg(n, extra))),
    older: (messages) => change(addOlder(w, { messages, hasOlder: false }, w.oldest)),
    // The screen's order: the scroll is asked for before the row is there.
    sendAt(n, extra) {
      w = receive(w, msg(n, { sender: { id: 'me' }, ...extra }));
      s.follow.came(newestKey(w));
      s.follow.toFoot();
      render();
      look();
    },
    // By a finger (`hand`), or a screen reader's or a wheel's move.
    move(to, { hand = true } = {}) {
      cutOff();
      if (hand) at(eventMs, () => s.follow.touched(true));
      moveTo(to, true);
    },
    lift: () => at(eventMs, () => s.follow.touched(false)),
    stop: () => {
      native.scroll = null;
    },
    run(ms) {
      for (const end = now + ms; now < end; now += 1) {
        tick();
        for (let due = jobs.filter((j) => j.t <= now); due.length; due = jobs.filter((j) => j.t <= now)) {
          jobs = jobs.filter((j) => !due.includes(j));
          due.forEach((j) => j.fn());
        }
      }
    }
  });
}

const burst = (s, { count = 12, every = 60, from = 61, h = [47, 47, 105] } = {}) => {
  for (let i = 0; i < count; i += 1) {
    s.arrive(from + i, { h: h[i % h.length] });
    s.run(every);
  }
};
const atFootAndRead = (s) => {
  s.run(2000);
  assert.equal(s.native.offset, 0, 'at the foot');
  assert.equal(s.count(), 0, 'nothing on the button');
  assert.ok(s.reads.length > 0, 'read');
  assert.ok(s.reads.every((r) => r.onScreen), 'only once the newest was on screen');
};

test('the stand-in list does what the iPhone did, with only the small threshold', () => {
  const old = () => {
    const s = screen({ carries: true, threshold: FOLLOWS });
    s.follow.came = () => {}; // no second try either
    s.follow.toFoot = s.scrollTo0;
    return s;
  };
  // Finding 4: it stops part-way through a burst.
  const s = old();
  burst(s);
  s.run(2000);
  assert.ok(s.native.offset > AT_END);
  // Finding 6: sent from further back, it's short by the message's height.
  const back = old();
  back.move(900);
  back.lift();
  back.run(500);
  back.sendAt(61, { h: 160 });
  back.run(2000);
  assert.equal(back.native.offset, 160);
});

for (const carries of [true, false]) {
  for (const every of [1, 10, 30, 60, 100, 200, 400]) {
    test(`messages ${every} ms apart at the foot (${carries ? 'iPhone' : 'Android'}): it ends at the foot, read, with no count on the way`, () => {
      const s = screen({ carries });
      burst(s, { every });
      atFootAndRead(s);
      assert.deepEqual(s.shown, [0]);
      assert.equal(s.scrolls, 0, 'the list did it by itself');
    });
  }
}

test('the same with a slow phone, on Android’s fewer events, and with tall messages', () => {
  for (const options of [{ carries: true, mountMs: 120 }, { carries: true, eventMs: 90 }, { mountMs: 120 }, { eventMs: 90 }, { mountMs: 90, eventMs: 90 }, { throttle: 32 }]) {
    const s = screen(options);
    burst(s, { h: [47, 400, 900] });
    atFootAndRead(s);
  }
});

test('sent from further back, with others close behind or two sent quickly: all at the foot', () => {
  for (const carries of [true, false]) {
    for (const from of [300, 900, 12_000]) {
      for (const every of [20, 60, 120, 200, 290]) {
        for (const mine of [true, false]) {
          const s = screen({ carries, throttle: carries ? 0 : 32 });
          s.move(from);
          s.run(50);
          s.lift();
          s.run(500);
          s.sendAt(61, { h: 105 });
          s.run(every);
          if (mine) s.sendAt(62, { h: 160 });
          else s.arrive(62, { h: 160 });
          if (!mine) atFootAndRead(s);
          s.run(2000);
          assert.equal(s.native.offset, 0, `from ${from}, ${every} ms apart`);
          assert.equal(s.count(), 0);
        }
      }
    }
  }
});

test('a phone that takes long to draw a message: not read before it’s there; nor stuck if its layout is never heard of', () => {
  for (const mountMs of [400, 500, 900]) {
    for (const carries of [true, false]) {
      const s = screen({ carries, mountMs });
      s.arrive(61);
      atFootAndRead(s);
      burst(s, { from: 62, count: 5 });
      atFootAndRead(s);
    }
  }
  const s = screen({ laysOut: false });
  s.arrive(61);
  s.run(1000);
  assert.equal(s.reads.length, 0);
  s.run(2000);
  assert.equal(s.reads.length, 1);
});

test('stopped on the way by something else (the keyboard, the Duo): sent there again', () => {
  const s = screen();
  burst(s, { count: 3 });
  s.stop();
  atFootAndRead(s);
  assert.equal(s.scrolls, 1);
});

test('one that can’t get there says so: a count, and it isn’t read', () => {
  const s = screen();
  s.arrive(61);
  for (let i = 0; i < 100; i += 1) {
    s.run(10);
    s.native.scroll = null;
    s.native.offset = Math.max(s.native.offset, 47);
  }
  s.run(1000);
  assert.equal(s.count(), 1);
  assert.equal(s.reads.length, 0);
  // And isn't stuck: read as it's scrolled to.
  s.move(0);
  s.lift();
  atFootAndRead(s);
});

test('sent from further back: all of it on screen, however far and tall', () => {
  for (const [from, h, carries, throttle] of [[300, 47, true, 0], [900, 160, true, 0], [12_000, 700, true, 0], [900, 160, false, 32], [12_000, 700, false, 32]]) {
    const s = screen({ carries, throttle });
    s.move(from);
    s.run(50);
    s.lift();
    s.run(500);
    assert.equal(s.follow.sticks, false);
    s.sendAt(61, { h });
    s.run(2000);
    assert.equal(s.native.offset, 0, `from ${from}`);
    assert.equal(s.scrolls, 1);
    // Theirs, right behind it.
    s.move(from);
    s.lift();
    s.run(500);
    s.sendAt(62, { h });
    burst(s, { count: 4, from: 63 });
    atFootAndRead(s);
  }
});

test('reading further up: nothing moves, however fast they come, and each is counted', () => {
  const s = screen();
  s.move(500);
  s.run(50);
  s.lift();
  s.run(500);
  const above = () => s.native.offset - s.native.rows.slice(60).reduce((sum, m) => sum + m.h, 0);
  burst(s, { count: 10 });
  s.run(1000);
  assert.equal(above(), 500);
  assert.equal(s.count(), 10);
  assert.equal(s.reads.length, 0);
  assert.equal(s.scrolls, 0);
});

test('taken further up by hand in the middle of a burst, it stays there', () => {
  const s = screen();
  burst(s, { count: 5 });
  s.move(700);
  s.run(60);
  s.lift();
  s.run(60);
  const held = s.native.offset;
  burst(s, { count: 5, from: 66, h: [47] });
  s.run(1000);
  assert.equal(s.native.offset, held + 5 * 47);
  assert.ok(s.count() >= 5);
  assert.ok(s.reads.every((r) => r.onScreen));
});

test('a screen reader or a wheel moves it with no finger: it stays there too', () => {
  const s = screen();
  s.move(600, { hand: false });
  s.run(100);
  s.arrive(61);
  s.run(1000);
  assert.equal(s.native.offset, 647);
  assert.equal(s.count(), 1);
});

test('earlier messages loading above change nothing', () => {
  const s = screen();
  s.older(range(-20, 0).map((m, i) => ({ ...m, id: `l${i}`, createdAt: new Date(Date.UTC(2026, 11, 21, 10, i)).toISOString() })));
  assert.equal(s.follow.coming, false);
  assert.equal(s.native.offset, 0);
});

test('off to a message further up, it doesn’t keep to the foot; a new list does, but for one on its way to a message', () => {
  const calls = [];
  const f = createFollow({ scrollToFoot: () => {}, onSticks: (v) => calls.push(v), onSettled: () => {}, setTimer: () => 1, clearTimer: () => {} });
  assert.equal(f.sticks, true);
  f.leave();
  f.scrolled(10, { live: false });
  assert.equal(f.sticks, false);
  f.opened();
  assert.equal(f.sticks, true);
  f.opened({ leaving: true });
  assert.equal(f.sticks, false);
  // Near the foot when it's done: there again.
  f.scrolled(50, { live: true });
  assert.equal(f.sticks, true);
  assert.deepEqual(calls, [false, true, false, true]);
});
