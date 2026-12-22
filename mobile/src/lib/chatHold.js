// Once a jump has landed on its message (or a fold on its place), only the
// member moves the list. It can move by itself: rows that haven't been drawn
// yet count as an average height, and as they're drawn the list gets longer or
// shorter below the message. React Native allows for that, but near the start
// of a chat Android does it twice when the list gets shorter: it pulls the
// scroll back to the new end (ReactScrollView's onLayoutChange), then takes
// off the difference as well (MaintainVisibleScrollPositionHelper), and the
// message slides off the top (U8). So each time the list changes height it's
// looked at, and put back if it has moved. Plain JS, tested in Node
// (test/chatHold.test.mjs has a stand-in for Android's list).
//
// After a fold it's held for longer, and never given another place (`steady`):
// the screen can be busy for over a second, and then does at once all it was
// asked to meanwhile. Until the member moves it, what the list says is on
// screen may be from before that, so nothing counts as seen (ChatRoom's look).
//
//   measure(id)       resolves with { row, list }, as chatJump.js has them
//   scrollTo(id, gap) puts the message's foot `gap` above the list's
//   onSettled()       a steady one has been still, or as near as it gets, for
//                     a while
import { gapFor } from './chatPlace.js';

export const HOLD_MS = 50;
const LOOKS = 6; // the change can reach the screen a while after it's heard of
const MOST_TRIES = 5; // for each change
const STEADY_LOOKS = 50; // about three seconds
const NEAR = 2;

// How far a row's foot is above the list's, or null when it isn't drawn.
export const footGap = ({ row, list } = {}) => (row?.height > 0 && list?.height > 0 ? list.top + list.height - row.top - row.height : null);

export function createHold({ measure, scrollTo, onSettled = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let held = null;
  let timer = null;
  let left = 0; // looks to go; 0 when it isn't being looked at
  let tries = 0;
  let last = null;

  const release = () => {
    held = null;
    left = 0;
    clearTimer(timer);
  };
  const next = () => {
    clearTimer(timer);
    timer = setTimer(look, HOLD_MS);
  };
  const look = async () => {
    const mine = held;
    const at = await measure(mine.id);
    if (held !== mine) return;
    const gap = footGap(at);
    left -= 1;
    if (mine.steady) {
      // Only once it's still: the last scroll may be on its way.
      const wanted = gap === null ? null : gapFor(mine.gap, at.row.height);
      if (gap !== null && Math.abs(gap - wanted) > NEAR && last !== null && Math.abs(gap - last) <= 1) scrollTo(mine.id, wanted);
      last = gap;
    } else if (gap !== null && Math.abs(gap - mine.gap) > NEAR) {
      // As near as it gets: that's its place now.
      if (tries >= MOST_TRIES) mine.gap = gap;
      else {
        tries += 1;
        left = LOOKS;
        scrollTo(mine.id, mine.gap);
      }
    }
    if (left > 0) next();
    else if (mine.steady) onSettled();
  };
  const watch = () => {
    left = held.steady ? STEADY_LOOKS : LOOKS;
    tries = 0;
    next();
  };

  return {
    // It has landed.
    hold(id, gap, { steady = false } = {}) {
      release();
      if (gap === null) return;
      held = { id, gap, steady };
      last = null;
      watch();
    },
    // The list changed height, or its screen did.
    changed: () => held && watch(),
    // It moved with no finger on it. Just after a change that's the list's
    // doing; otherwise a screen reader's or a wheel's, and so the member's.
    scrolled: () => held && !left && release(),
    // A finger, another jump, off to the newest.
    release,
    get holding() {
      return held?.id ?? null;
    },
    // After a fold, not moved by the member yet: { id, gap }, or null.
    get steady() {
      return held?.steady ? { id: held.id, gap: held.gap } : null;
    },
    // The list may still be moving by itself.
    get settling() {
      return left > 0;
    }
  };
}
