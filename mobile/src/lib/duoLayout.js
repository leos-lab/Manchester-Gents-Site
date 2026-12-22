// List and detail side by side (iPhone Duo unfolded, iPad, wide windows).
// Plain functions with no React or native imports, so test/duoLayout.test.mjs
// can run them in Node. The hooks and the SplitView component use them.

// Two panes only when each gets at least a phone-sized column: a chat row,
// an event card and message bubbles need about 320pt. The height rule keeps
// a phone held sideways single-column: a conversation pane there would leave
// too little room for its header, messages and composer.
export const MIN_PANE_WIDTH = 320;
export const MIN_SPLIT_HEIGHT = 500;

// Whether a window (or screen) has room for list and detail. `left`/`right`
// are its side safe-area insets (e.g. the folded Duo's 84pt rail), which
// content can't use.
// At the largest text sizes a 320pt pane breaks names mid-word, so the
// panes need room for the text, not just the points: each pane's minimum
// grows with the text size above 1.3x (F9: Accessibility XXXL is about 3x,
// which gives one column on the open Duo).
export const SPLIT_FONT_SCALE = 1.3;
export function canSplit({ width, height, left = 0, right = 0, fontScale = 1 }) {
  const pane = MIN_PANE_WIDTH * Math.max(1, fontScale / SPLIT_FONT_SCALE);
  return width - left - right >= pane * 2 && height >= MIN_SPLIT_HEIGHT;
}

const valid = (f) => Boolean(f) && f.width > 0 && f.height > 0 && Number.isFinite(f.x);

// Where the list pane ends and the detail pane starts, in the container's own
// coordinates. `frames` come from a native ArrangementView laid out over the
// container (src/components/DuoProbe.ios.js): `primary` and `secondary` are
// the two areas iOS gives a split arrangement, which leave the fold's
// division region out when the Duo is partly folded, and `arrangement` is the
// whole view. All three are in window coordinates, as is `containerX`.
// Anything missing, stale (from before a resize) or overlapping (iOS older
// than 27.1, where there's no arrangement) falls back to an even split of
// the space between the side insets.
export function splitPanes({ width, left = 0, right = 0, containerX = 0, frames = null }) {
  const usable = width - left - right;
  const middle = left + usable / 2;
  const even = { listEnd: middle, detailStart: middle, gap: 0, measured: false };
  if (!frames) return even;
  const { arrangement, primary, secondary } = frames;
  if (![arrangement, primary, secondary].every(valid)) return even;

  // The arrangement fills either the safe area or the whole container,
  // depending on how its host handles safe areas; anything else is stale.
  const offset = arrangement.x - containerX;
  const fillsSafeArea = Math.abs(arrangement.width - usable) <= 2 && Math.abs(offset - left) <= 2;
  const fillsContainer = Math.abs(arrangement.width - width) <= 2 && Math.abs(offset) <= 2;
  if (!fillsSafeArea && !fillsContainer) return even;

  const [first, second] = primary.x <= secondary.x ? [primary, secondary] : [secondary, primary];
  const listEnd = first.x + first.width - containerX;
  const detailStart = second.x - containerX;
  if (detailStart < listEnd - 1) return even; // stacked or overlapping: not a split
  // Each pane still needs most of a column; a lopsided result means the
  // frames don't describe this container.
  const minimum = MIN_PANE_WIDTH * 0.75;
  if (listEnd - left < minimum || width - right - detailStart < minimum) return even;
  return { listEnd, detailStart, gap: Math.max(0, detailStart - listEnd), measured: true };
}

// Safe-area insets for the content of each pane. The list keeps the screen's
// top and bottom (its scroll view sits under the bars and adjusts itself);
// the detail pane is placed between the bars, so it gets none. Each pane only
// keeps a side inset where it touches that edge of the screen.
export function paneInsets({ outer, local, width, listEnd, detailStart }) {
  return {
    list: {
      top: outer.top,
      bottom: outer.bottom,
      left: local.left,
      right: Math.max(0, local.right - (width - listEnd))
    },
    detail: {
      top: 0,
      bottom: 0,
      left: Math.max(0, local.left - detailStart),
      right: local.right
    }
  };
}

// Folding and unfolding with something open (UISplitViewController-style):
// - list screen, split -> single with an item selected: push the item, so the
//   folded phone shows what was open ('push');
// - a detail screen that was pushed from that list, now wide enough to split:
//   go back to the list, which shows the item in its detail pane ('collapse').
// The list screen pushes once it's focused (it might be under another screen
// or on another tab when the device folds), so `pending` carries the fold over.
// `byItself`: the selected item was opened to fill the pane, not chosen, so
// folding goes back to the list the member was on.
export function listFoldStep({ wasSplit, split, selected, byItself = false, focused, pending }) {
  let wait = pending;
  if (split) wait = false;
  else if (wasSplit && selected && !byItself) wait = true;
  if (wait && focused && selected && !split) return { push: true, pending: false };
  return { push: false, pending: wait };
}

export function shouldCollapseDetail({ split, focused, fromList, canGoBack }) {
  return Boolean(split && focused && fromList && canGoBack);
}

// What a list + detail screen opens beside the list by itself: `candidate`,
// once per list ('open'), and only when nothing is open. `current` is what's
// open now, read when this is decided, not when the list last rendered: on
// unfolding, the pushed detail puts its own item in the pane in the same
// moment, and a stale "nothing" replaced it with another chat, marking that
// one read. While another screen covers the list (`focused` false) it waits,
// as that screen may be about to move into the pane. Once something has been
// open beside the list, closing it leaves the pane empty ('done').
export function defaultDetailStep({ split, focused, current, candidate, done }) {
  if (done || !split) return null;
  if (current) return 'done';
  return focused && candidate ? 'open' : null;
}

// A pushed detail going away: whether its list forgets it. Closed by the
// member while there's one pane, unfolding later mustn't bring it back
// beside the list; moving into the pane, it's still open.
export const forgetDetail = ({ split, movedToPane }) => !split && !movedToPane;

// What the Chats list shows beside it. A chat only once the member has chosen
// one: an open chat in front counts as read, and tells the others so.
//   'chat' | 'choose' | 'none' (no chats yet) | null (not known yet)
export function chatPane({ selected, rooms, status, configured = true }) {
  if (selected) return 'chat';
  if (rooms.length) return 'choose';
  return configured && status === 'ready' ? 'none' : null;
}

// How far down a list has been scrolled, kept across folding (useKeptScroll):
// `y` is the list's offset, `inset` what its top rests under, `kept` the
// distance so far. Only the member's own scrolling moves it. iOS moves the
// offset too as the bars change height, and taking that for scrolling put an
// unfolded list ~110pt down, its first rows behind the header. Any other
// move counts only when it ends at the top (a tap on the tab or the clock).
export function keptDistance({ y, inset, scrolling, kept }) {
  const distance = Math.max(0, y + inset);
  if (scrolling || distance <= 1) return distance;
  return kept ?? 0;
}

// What a list's top rests under in this layout, learned from the offsets iOS
// gives it while nobody is touching it at the top. `known` is what's been
// learned so far, `changed` whether the device has folded or unfolded since
// the list opened.
//   - Opening, it settles in steps (the bar, then the large title): the
//     furthest is the one.
//   - Unfolding, the bars get shorter and iOS brings the list along: the last.
//   - Folding, they get taller and iOS leaves the list where it was, behind
//     them: nothing to learn (useKeptScroll puts it right).
export function restingInset({ y, known, split, changed }) {
  if (!changed) return Math.max(known ?? 0, -y);
  return split ? -y : known;
}

// After folding or unfolding: whether to put the list back where it was. At
// the top, iOS sees to unfolding itself (above), unless we know just where the
// top is (`solid`: under a solid header, 0).
export const putBack = ({ split, solid, kept }) => !split || solid || !keptAtTop(kept);

// At the top, or as good as.
export const keptAtTop = (kept) => kept == null || kept < 24;

// Folding brings the large title back (listHeaderOptions in navigation.js).
// iOS brings it back full size whatever the list under it is doing, and only
// lets it go again when a finger scrolls the list, so on a list that's
// scrolled it sat over the rows (Duo N1). Such a list keeps the small title...
export const keepsSmallTitle = ({ split, largeTitle, kept }) => Boolean(largeTitle && !split && !keptAtTop(kept));

// ...until it's back at its top and nobody is moving it.
export const backAtTop = ({ y, inset, scrolling }) => !scrolling && Math.abs(y + inset) <= 1;
