// Keeping the website chat's list at its newest message: photos have no
// height until they load, so the end moves after the list has been put there.
// It goes with it until the member scrolls away. Apart from React, with the
// list passed in, so it can be tested in Node.
//
// Where the list is comes from its scroll events, which arrive late and
// aren't all the member's: a resize (the phone keyboard, Search closing
// beside the chat) makes the browser scroll too. So whatever puts the list
// somewhere says so here at once (`put`, `go`, `left`), rather than leaving
// it to the event, and a wheel, finger or key says it's the member (`moved`).

const AT_END = 40; // this near the end is at it
const NEAR_END = 200; // and this near, a new message is gone to
const RESIZED_MS = 600; // scrolls after a resize may be the browser's own
const MOVING_MS = 300; // the member is still scrolling
const SETTLE_MS = 350; // iOS settles the layout after the first resize

// list()      the scrolling element, or null
// newest()    whether the end of what's loaded is the end of the chat
// finding()   whether a message is being looked for, to jump to
// smooth()    whether scrolling may be animated
// whenStill(el, done)  calls back once it has stopped scrolling; returns what cancels it
// onLook()    the list may have moved: look at what's on screen
export function chatFoot({ list, newest, finding, smooth, whenStill, onLook, now = Date.now, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let fromEnd = 0; // when it was last scrolled: the end may have moved since
  let last = { top: 0, height: 0 };
  let resizedAt = -Infinity;
  let movedAt = -Infinity;
  let going = null; // scrolling to the end: what cancels the watch on it
  let leaving = false; // on the way to a message somewhere else
  let timer = null;

  const place = (el) => ({ top: el.scrollTop, height: el.scrollHeight });
  const toEnd = (el) => el.scrollHeight - el.scrollTop - el.clientHeight;
  const arrive = () => {
    going?.();
    going = null;
    leaving = false;
  };
  const put = () => {
    const el = list();
    arrive();
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    last = place(el);
    fromEnd = 0;
    movedAt = -Infinity;
  };
  const later = () => {
    clearTimer(timer);
    timer = setTimer(() => {
      keep();
      onLook();
    }, SETTLE_MS);
  };
  // To the end again, if that's where it was or is going.
  const keep = () => {
    const el = list();
    if (!el || !newest()) return;
    if (going) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    else if (fromEnd < AT_END) {
      if (now() - movedAt < MOVING_MS) later();
      else put();
    }
  };

  return {
    // At the end, now.
    put,
    // To the end, by scrolling. However it's cut short, it ends there.
    go() {
      const el = list();
      if (!el) return;
      if (!smooth()) {
        put();
        return;
      }
      arrive();
      movedAt = -Infinity;
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      going = whenStill(el, put);
    },
    // Off to a message somewhere else, and there.
    left() {
      arrive();
      leaving = true;
      fromEnd = Infinity;
    },
    landed() {
      const el = list();
      leaving = false;
      if (el) fromEnd = toEnd(el);
    },
    // The member is scrolling, away from the end.
    moved() {
      movedAt = now();
      const el = list();
      // Chromium would carry on to the end regardless.
      if (going && el) el.scrollTop = el.scrollTop;
      arrive();
    },
    // A photo has loaded, and the list is longer.
    loaded: keep,
    resized() {
      resizedAt = now();
      keep();
      later();
    },
    scrolled() {
      const el = list();
      if (!el) return;
      const before = last;
      last = place(el);
      // The first steps of a smooth jump are still near the end.
      if (leaving) return;
      if (fromEnd < AT_END && !going) {
        if (now() - resizedAt < RESIZED_MS && movedAt < resizedAt - RESIZED_MS) return;
        // It grew just as it was put at the end: it's still meant to be there.
        if (last.height > before.height && last.top >= before.top && !finding()) {
          keep();
          return;
        }
      }
      fromEnd = toEnd(el);
      if (fromEnd < 2) arrive();
    },
    near: () => Boolean(going) || fromEnd < NEAR_END,
    stop() {
      arrive();
      clearTimer(timer);
    }
  };
}
