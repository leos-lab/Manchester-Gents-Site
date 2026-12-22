// A message to open a chat at, picked on another screen (app/chat-search.js):
// { roomId, messageId }. The chat takes it up when it's in front again, which
// on the iPhone Duo can be another copy of it than the search was opened from
// (folded or unfolded meanwhile), so it's kept until a chat has got there.
// Forgotten after a while, so a chat opened later isn't sent back in time.
const KEPT_MS = 15_000;

let wanted = null;

export function askJump({ roomId, messageId }, now = Date.now()) {
  wanted = { roomId, messageId, until: now + KEPT_MS };
}

// The message to open this chat at, or null.
export function pendingJump(roomId, now = Date.now()) {
  if (wanted && now >= wanted.until) wanted = null;
  return wanted && wanted.roomId === roomId ? wanted.messageId : null;
}

// It's there (or can't be found).
export function jumpDone(messageId) {
  if (wanted?.messageId === messageId) wanted = null;
}

// Whether a jump's scroll has got there. Asking a list to scroll isn't enough:
// its rows may not be measured yet, and one that changes height, the keyboard
// or a new message can carry it off again (1 jump in 6 on Android, N10). So
// it's looked at every LANDING_MS until it stays put with the message in view:
//   row, list  where they are in the window ({ top, height }), or null
//   shows      whether the list itself counts the message as on screen
// Gives 'there', 'wait' (still moving), 'again' (scroll to it again) or 'lost'
// (it never got there).
//
// `folded`: the iPhone Duo was folded or unfolded a moment ago. The list may
// not move for over a second then, and what it says is on screen may be from
// before (chatPlace.js, placing), so it's given longer, and only measuring counts.
export const LANDING_MS = 100;
const MOST_LOOKS = 20;
const MOST_LOOKS_FOLDED = 80;
const IN_VIEW = 0.9; // of the message, or of the list if that's shorter
const LOOKS_SHOWN = 4; // long enough to believe the list over the measuring

export function landing({ folded = false } = {}) {
  const most = folded ? MOST_LOOKS_FOLDED : MOST_LOOKS;
  let looks = 0;
  let shown = 0;
  let last = null;
  return ({ row, list, shows: said }) => {
    const shows = said && !folded;
    looks += 1;
    const measured = row?.height > 0 && list?.height > 0;
    const top = measured ? row.top - list.top : null;
    const moving = measured && (last === null || Math.abs(top - last) > 1);
    last = top;
    const inView = measured ? (Math.min(top + row.height, list.height) - Math.max(top, 0)) / Math.min(row.height, list.height) : 0;
    if (!moving) {
      if (inView >= IN_VIEW) return 'there';
      shown = shows ? shown + 1 : 0;
      if (shown >= LOOKS_SHOWN) return 'there';
    }
    if (looks >= most) return inView > 0 || shows ? 'there' : 'lost';
    return moving ? 'wait' : 'again';
  };
}
