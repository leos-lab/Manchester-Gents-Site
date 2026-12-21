// The website chat's presence rules, apart from React so they can be tested
// in Node (test/chatPresence.test.mjs).

// Read receipts mean the chat was open and on screen: the tab visible and
// focused, and connected now. A read is never queued to go out later, when
// the tab may have been hidden.
export function canMarkRead({ visible, focused, status }) {
  return Boolean(visible) && Boolean(focused) && status === 'ready';
}

// A tab hidden this long leaves its open chat's room on the chat server, so
// the member counts as away and gets pushes; shown again, it re-joins.
export const AWAY_AFTER_MS = 30_000;

// hidden() and visible() as the tab's visibility changes; onAway after the
// grace period, onBack when it's shown again after that. cancel() when the
// chat closes.
export function awayTimer({ onAway, onBack, wait = AWAY_AFTER_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let timer = null;
  let away = false;
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  return {
    hidden() {
      if (away || timer !== null) return;
      timer = setTimer(() => {
        timer = null;
        away = true;
        onAway();
      }, wait);
    },
    visible() {
      stop();
      if (!away) return;
      away = false;
      onBack();
    },
    cancel() {
      stop();
      away = false;
    },
    isAway: () => away
  };
}
