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
//   measure(id)       resolves with { row, list }, as chatJump.js has them
//   scrollTo(id, gap) puts the message's foot `gap` above the list's
export const HOLD_MS = 50;
const LOOKS = 6; // the change can reach the screen a while after it's heard of
const MOST_TRIES = 5; // for each change
const NEAR = 2;

// How far a row's foot is above the list's, or null when it isn't drawn.
export const footGap = ({ row, list } = {}) => (row?.height > 0 && list?.height > 0 ? list.top + list.height - row.top - row.height : null);

export function createHold({ measure, scrollTo, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let held = null;
  let timer = null;
  let left = 0; // looks to go; 0 when it isn't being looked at
  let tries = 0;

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
    const gap = footGap(await measure(mine.id));
    if (held !== mine) return;
    left -= 1;
    if (gap !== null && Math.abs(gap - mine.gap) > NEAR) {
      // As near as it gets: that's its place now.
      if (tries >= MOST_TRIES) mine.gap = gap;
      else {
        tries += 1;
        left = LOOKS;
        scrollTo(mine.id, mine.gap);
      }
    }
    if (left > 0) next();
  };
  const watch = () => {
    left = LOOKS;
    tries = 0;
    next();
  };

  return {
    // It has landed.
    hold(id, gap) {
      release();
      if (gap === null) return;
      held = { id, gap };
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
    }
  };
}
