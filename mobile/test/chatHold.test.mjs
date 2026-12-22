import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFollow } from '../src/lib/chatFollow.js';
import { createHold, footGap } from '../src/lib/chatHold.js';

// A stand-in for Android's (upside down) list with rows that aren't drawn yet,
// on a clock. Rows are counted from the foot, and one that has never been
// drawn has the average height of those that have (VirtualizedList's spacers).
// As more are drawn: the scroll is first pulled back to the new end
// (ReactScrollView.onLayoutChange), then moved by as much as the first row on
// screen has (MaintainVisibleScrollPositionHelper).
const VIEW = 625;
const EVENT_MS = 8;
const MOUNT_MS = 16;

function chat({ below, above, drawnBelow, holds = true, target = 45 }) {
  let now = 0;
  let jobs = [];
  const at = (ms, fn) => {
    const job = { t: now + ms, fn };
    jobs.push(job);
    return job;
  };
  const rows = [...below, target, ...above];
  const index = below.length;
  const drawn = new Set(rows.map((_, i) => i).filter((i) => i >= index - drawnBelow));
  const height = (i) => {
    if (drawn.has(i)) return rows[i];
    const known = [...drawn].map((k) => rows[k]);
    return known.reduce((a, b) => a + b, 0) / known.length;
  };
  const upTo = (n) => rows.slice(0, n).reduce((sum, _, i) => sum + height(i), 0);
  const end = () => Math.max(0, upTo(rows.length) - VIEW);
  const s = { offset: 0, moves: 0, scrolls: 0 };
  const place = () => ({ list: { top: 100, height: VIEW }, row: { top: 100 + VIEW - (upTo(index) - s.offset) - target, height: target } });
  const follow = createFollow({ scrollToFoot: () => assert.fail('to the foot'), onSticks: () => {}, onSettled: () => {}, setTimer: (fn, ms) => at(ms, fn), clearTimer: () => {} });
  const hold = createHold({
    measure: async () => place(),
    scrollTo: (_, gap) => {
      s.scrolls += 1;
      at(MOUNT_MS, () => move(Math.min(end(), Math.max(0, upTo(index) - gap))));
    },
    setTimer: (fn, ms) => at(ms, fn),
    clearTimer: (job) => {
      jobs = jobs.filter((j) => j !== job);
    }
  });
  const move = (to) => {
    if (to === s.offset) return;
    s.offset = to;
    s.moves += 1;
    at(EVENT_MS, () => {
      follow.scrolled(to, { live: true });
      hold.scrolled();
    });
  };
  // Ten more rows drawn, nearest first.
  const draw = () => {
    const next = rows.map((_, i) => i).filter((i) => !drawn.has(i)).slice(-10);
    if (!next.length) return false;
    // JS hears of the new height as it's laid out, before it's on screen.
    hold.changed();
    at(MOUNT_MS, () => {
      const first = rows.findIndex((_, i) => upTo(i + 1) > s.offset);
      const was = upTo(first);
      next.forEach((i) => drawn.add(i));
      const pulled = Math.min(s.offset, end());
      move(pulled + (upTo(first) - was));
    });
    return true;
  };
  // Landed in the middle.
  follow.leave();
  s.offset = Math.min(end(), upTo(index) - VIEW / 2);
  const landed = footGap(place());
  follow.scrolled(s.offset, { live: true });
  if (holds) hold.hold('needle', landed);
  return Object.assign(s, {
    hold,
    landed,
    draw,
    gap: () => footGap(place()),
    byHand(to) {
      hold.release();
      move(to);
    },
    wheel: move,
    async run(ms) {
      for (const until = now + ms; now < until; now += 1) {
        const due = jobs.filter((j) => j.t <= now);
        jobs = jobs.filter((j) => !due.includes(j));
        for (const job of due) await job.fn();
      }
    },
    async drawAll(every = 50) {
      while (draw()) await s.run(every);
      await s.run(1000);
    }
  });
}
const many = (n, h) => Array.from({ length: n }, () => h);
const cards = [120, 45, 170, 45, 120, 45]; // the six before it, link cards among them
const slid = (s) => s.landed - s.gap();

test('the stand-in list does what Android did (U8): near the start, once the short rows below are drawn, the message slides up', async () => {
  const s = chat({ below: many(50, 45), above: cards, drawnBelow: 8, holds: false });
  await s.drawAll();
  assert.ok(slid(s) < -76, `slid ${-slid(s)} (the tester saw 76 to 380 pt)`);
  // More of them (sent since): it slides further.
  const more = chat({ below: many(60, 45), above: cards, drawnBelow: 8, holds: false });
  await more.drawAll();
  assert.ok(slid(more) < slid(s));
});

test('in the middle of the chat, or with every row drawn before, it didn’t', async () => {
  for (const options of [{ below: many(50, 45), above: [...cards, ...many(40, 60)], drawnBelow: 8 }, { below: many(50, 45), above: cards, drawnBelow: 50 }]) {
    const s = chat({ ...options, holds: false });
    await s.drawAll();
    assert.ok(Math.abs(slid(s)) < 1);
    assert.equal(s.moves > 0 && options.drawnBelow === 50, false);
  }
});

for (const every of [16, 50, 120, 400]) {
  test(`held: drawn ${every} ms apart, it ends where it landed`, async () => {
    for (const [below, above] of [[many(50, 45), cards], [many(60, 45), cards], [many(150, 45), cards], [many(50, 200), cards], [many(50, 45), []]]) {
      const s = chat({ below, above, drawnBelow: 8 });
      await s.drawAll(every);
      assert.ok(Math.abs(slid(s)) <= 2, `off by ${slid(s)}`);
      assert.equal(s.hold.holding, 'needle');
    }
  });
}

test('nothing to put right: the list isn’t touched', async () => {
  const s = chat({ below: many(50, 45), above: [...cards, ...many(40, 60)], drawnBelow: 8 });
  await s.drawAll();
  assert.equal(s.scrolls, 0);
});

test('moved by the member, by hand or with a wheel or screen reader: it’s never pulled back', async () => {
  for (const how of ['byHand', 'wheel']) {
    const s = chat({ below: many(50, 45), above: many(40, 60), drawnBelow: 8 });
    await s.run(1000);
    s[how](s.offset + 300);
    await s.run(100);
    assert.equal(s.hold.holding, null);
    await s.drawAll();
    assert.equal(s.scrolls, 0);
    assert.ok(Math.abs(Math.abs(slid(s)) - 300) < 1, `moved ${slid(s)}`);
  }
});

test('somewhere it can’t be: a few tries, then that’s its place; and a row that isn’t drawn is left alone', async () => {
  let gap = 100;
  let scrolls = 0;
  let timers = [];
  const hold = createHold({
    measure: async () => (gap === null ? {} : { row: { top: 500 - gap, height: 0.001 }, list: { top: 0, height: 500 } }),
    scrollTo: () => (scrolls += 1),
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => (timers = [])
  });
  const run = async () => {
    let looks = 0;
    while (timers.length && looks < 100) {
      looks += 1;
      await timers.shift()();
    }
    assert.ok(looks < 100, 'it ends');
  };
  hold.hold('m', 100);
  await run();
  gap = 40;
  hold.changed();
  await run();
  assert.equal(scrolls, 5);
  hold.changed();
  await run();
  assert.equal(scrolls, 5);
  gap = null;
  hold.changed();
  await run();
  assert.equal(scrolls, 5);
  // Landed without having been measured: nothing to hold.
  hold.hold('m', null);
  assert.equal(hold.holding, null);
});

// A list that hears nothing for a while, then does all it was asked at once,
// as the iPhone Duo's does while it unfolds (its log: 1.4 s).
function busyList({ busyMs, gap }) {
  let now = 0;
  let jobs = [];
  const asked = [];
  const s = { gap, settled: 0, looks: 0 };
  const hold = createHold({
    measure: async () => {
      s.looks += 1;
      return { row: { top: 500 - s.gap - 50, height: 50 }, list: { top: 0, height: 500 } };
    },
    scrollTo: (_, to) => (now < busyMs ? asked.push(to) : (s.gap = to)),
    onSettled: () => (s.settled += 1),
    setTimer: (fn, ms) => {
      const job = { t: now + ms, fn };
      jobs.push(job);
      return job;
    },
    clearTimer: (job) => (jobs = jobs.filter((j) => j !== job))
  });
  const run = async (ms) => {
    for (const until = now + ms; now < until; now += 1) {
      if (now === busyMs && asked.length) s.gap = asked.at(-1);
      const due = jobs.filter((j) => j.t <= now);
      jobs = jobs.filter((j) => !due.includes(j));
      for (const job of due) await job.fn();
    }
  };
  return Object.assign(s, { hold, run });
}

test('after a fold: a list too busy to answer is never taken to be where it should be', async () => {
  // Any other landing takes where the list is for its place after a few tries,
  // and that was the newest message.
  const before = busyList({ busyMs: 1400, gap: 2130 });
  before.hold.hold('m', -10);
  await before.run(5000);
  assert.equal(before.settled, 0);
  const s = busyList({ busyMs: 1400, gap: 2130 });
  s.hold.hold('m', -10, { steady: true });
  await s.run(1000);
  assert.equal(s.hold.settling, true);
  assert.deepEqual(s.hold.steady, { id: 'm', gap: -10 });
  await s.run(4000);
  assert.equal(s.gap, -10);
  assert.equal(s.settled, 1);
  assert.equal(s.hold.settling, false);
  assert.deepEqual(s.hold.steady, { id: 'm', gap: -10 });
});

test('after a fold: somewhere it can’t be, it stops looking but keeps the place, for the next fold', async () => {
  const s = busyList({ busyMs: Infinity, gap: 300 });
  s.hold.hold('m', -10, { steady: true });
  await s.run(10_000);
  assert.ok(s.looks <= 50);
  assert.equal(s.settled, 1);
  assert.deepEqual(s.hold.steady, { id: 'm', gap: -10 });
  // Moved with no finger on it since (a wheel, a screen reader): the member's.
  s.hold.scrolled();
  assert.equal(s.hold.steady, null);
});

test('after a fold: hardly any of it showed, and it’s shorter here: some of it still does', async () => {
  const s = busyList({ busyMs: 0, gap: 100 });
  s.hold.hold('m', -300, { steady: true });
  await s.run(5000);
  assert.equal(s.gap, -10); // 40 of its 50
  assert.equal(s.hold.steady.gap, -300);
});
