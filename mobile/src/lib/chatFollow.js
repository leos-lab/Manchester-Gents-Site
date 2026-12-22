// Whether a chat's list keeps to its foot, as new messages come (the app's
// inverted list: its offset is how far it is from the newest). Plain JS, so
// it can be tested in Node (test/chatFollow.test.mjs has a stand-in list).
//
// React Native keeps the list's place as a message goes in, then scrolls to
// the foot if it was within `autoscrollToTopThreshold` of it just before
// (maintainVisibleContentPosition). That's where it was on its way there for
// the last message, too: a few close together, and it's further off than any
// small threshold, so it stops there for good. So while the list belongs at
// the foot the threshold is as good as endless, and it's only a small one
// once a finger is on the list, or it has been taken further up.

// How near the foot it is for the newest message to be on screen, and to
// belong there.
export const AT_END = 40;
export const FOLLOWS = 80;
const ANYWHERE = 1_000_000;
// With no word from the list for this long, it is where it last said.
export const SETTLED_MS = 250;

// The list's maintainVisibleContentPosition. `live`: it shows the newest
// messages and has settled among them; before that it must only hold still.
const HOLD = { minIndexForVisible: 0 };
const NEAR = { minIndexForVisible: 0, autoscrollToTopThreshold: FOLLOWS };
const ALWAYS = { minIndexForVisible: 0, autoscrollToTopThreshold: ANYWHERE };
export const keepPlace = ({ live, sticks }) => (!live ? HOLD : sticks ? ALWAYS : NEAR);

const newestKey = (w) => {
  const m = w.messages[w.messages.length - 1];
  return m && (m.clientId || m.id);
};
// Whether messages went in at or near the foot (not earlier ones above).
export const grewBelow = (before, after) =>
  newestKey(before) !== newestKey(after) || (after.messages.length > before.messages.length && before.oldest?.id === after.oldest?.id);

//   scrollToFoot()   asks the list to go there
//   onSticks(bool)   it keeps to the foot, or not any more
//   onSettled()      the list has settled after a message came
export function createFollow({ scrollToFoot, onSticks, onSettled, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let atFoot = true; // it belongs at the foot
  let hand = false; // a finger is on it
  let due = false; // on its way to the foot by itself, from wherever it is
  let coming = false; // messages have gone in: where it says it is may be from before
  let tried = false;
  let offset = 0;
  let timer = null;
  let told = true;

  const sticks = () => atFoot && !hand;
  const tell = () => {
    if (told === sticks()) return;
    told = sticks();
    onSticks(told);
  };
  const wait = () => {
    clearTimer(timer);
    timer = setTimer(settle, SETTLED_MS);
  };
  // It has stopped. Short of the foot (something else moved it on the way:
  // the keyboard, the Duo opening), it's sent there again, once.
  const settle = () => {
    timer = null;
    if (due && sticks() && offset > 1 && !tried) {
      tried = true;
      wait();
      scrollToFoot();
      return;
    }
    due = false;
    const came = coming;
    coming = false;
    if (came) onSettled();
  };

  return {
    get sticks() {
      return sticks();
    },
    get coming() {
      return coming;
    },
    // Messages went in at the foot (grewBelow).
    came() {
      coming = true;
      due = due || sticks();
      tried = false;
      wait();
    },
    // To the foot from wherever it is: the button, or a message just sent.
    toFoot() {
      atFoot = true;
      hand = false;
      due = true;
      tried = false;
      tell();
      wait();
      scrollToFoot();
    },
    // Off to a message further up.
    leave() {
      atFoot = false;
      due = false;
      tell();
    },
    // A new list, at its foot, or on its way to a message (`leaving`).
    opened({ leaving = false } = {}) {
      offset = 0;
      atFoot = !leaving;
      hand = false;
      due = false;
      coming = true;
      tell();
      wait();
    },
    touched(on) {
      hand = on;
      if (on) due = false;
      else if (offset > FOLLOWS) atFoot = false;
      tell();
    },
    // Where the list says it is. Not `live`, its foot isn't the chat's.
    // Further up without a finger is a screen reader or a wheel, unless it's
    // on its way down.
    scrolled(to, { live }) {
      offset = to;
      if (!live) atFoot = false;
      else if (offset <= FOLLOWS) atFoot = true;
      else if (hand || !due) atFoot = false;
      tell();
      if (timer !== null && sticks()) wait();
    },
    stop() {
      clearTimer(timer);
      timer = null;
    }
  };
}
