// iPhone Duo list + detail layout rules (src/lib/duoLayout.js): when to split,
// where the panes go around the fold, each pane's insets, and what happens to
// the open item when the device folds or unfolds. Sizes are the Duo
// simulator's (outer 466x678pt with an 84pt side rail, inner 669x951pt) plus
// ordinary iPhones and iPads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backAtTop, canSplit, chatPane, splitPanes, paneInsets, listFoldStep, shouldCollapseDetail, defaultDetailStep, forgetDetail, keepsSmallTitle, keptAtTop, keptDistance, putBack, restingInset, MIN_PANE_WIDTH } from '../src/lib/duoLayout.js';

test('splits only where two phone-sized panes fit', () => {
  // iPhone Duo folded (outer display), portrait and landscape, rail on a side.
  assert.equal(canSplit({ width: 466, height: 678, left: 0, right: 84 }), false);
  assert.equal(canSplit({ width: 678, height: 466, left: 0, right: 84 }), false);
  // Unfolded (inner display), portrait and landscape with the side rail.
  assert.equal(canSplit({ width: 669, height: 951 }), true);
  assert.equal(canSplit({ width: 951, height: 669, left: 0, right: 84 }), true);
  // Ordinary iPhones stay single column, held either way.
  assert.equal(canSplit({ width: 402, height: 874 }), false);
  assert.equal(canSplit({ width: 874, height: 402, left: 62, right: 62 }), false);
  assert.equal(canSplit({ width: 956, height: 440, left: 62, right: 62 }), false);
  // iPad full screen splits; a narrow Split View / Slide Over window doesn't.
  assert.equal(canSplit({ width: 1024, height: 1366 }), true);
  assert.equal(canSplit({ width: 375, height: 1366 }), false);
  // The side insets count against the width.
  assert.equal(canSplit({ width: MIN_PANE_WIDTH * 2, height: 900 }), true);
  assert.equal(canSplit({ width: MIN_PANE_WIDTH * 2, height: 900, left: 1 }), false);
});

const frame = (x, width, y = 0, height = 800) => ({ x, y, width, height });

test('without arrangement frames the panes split evenly between the insets', () => {
  assert.deepEqual(splitPanes({ width: 669 }), { listEnd: 334.5, detailStart: 334.5, gap: 0, measured: false });
  const railed = splitPanes({ width: 951, right: 84 });
  assert.equal(railed.listEnd, (951 - 84) / 2);
});

test('fully open: the panes meet where the arrangement splits', () => {
  const frames = { arrangement: frame(0, 669), primary: frame(0, 334.5), secondary: frame(334.5, 334.5) };
  assert.deepEqual(splitPanes({ width: 669, frames }), { listEnd: 334.5, detailStart: 334.5, gap: 0, measured: true });
});

test('partly folded: the division region stays empty between the panes', () => {
  // Landscape inner display with the side rail on the right; the arrangement
  // fills the safe area and leaves 24pt around the fold.
  const frames = { arrangement: frame(0, 867), primary: frame(0, 421.5), secondary: frame(445.5, 421.5) };
  const panes = splitPanes({ width: 951, right: 84, frames });
  assert.deepEqual(panes, { listEnd: 421.5, detailStart: 445.5, gap: 24, measured: true });
});

test('unequal panes from the system are kept', () => {
  const frames = { arrangement: frame(0, 951), primary: frame(0, 380), secondary: frame(380, 571) };
  const panes = splitPanes({ width: 951, frames });
  assert.equal(panes.listEnd, 380);
  assert.equal(panes.measured, true);
});

test('frames are window coordinates: the container offset is removed', () => {
  // A screen inset by a left rail (Split View on the right-hand side).
  const frames = { arrangement: frame(184, 767), primary: frame(184, 383.5), secondary: frame(567.5, 383.5) };
  const panes = splitPanes({ width: 851, left: 84, containerX: 100, frames });
  assert.deepEqual(panes, { listEnd: 467.5, detailStart: 467.5, gap: 0, measured: true });
});

test('right-to-left arrangements still put the list on the left', () => {
  const frames = { arrangement: frame(0, 669), primary: frame(334.5, 334.5), secondary: frame(0, 334.5) };
  assert.equal(splitPanes({ width: 669, frames }).listEnd, 334.5);
});

test('stale, overlapping or lopsided frames fall back to an even split', () => {
  const even = { listEnd: 334.5, detailStart: 334.5, gap: 0, measured: false };
  // From before the device folded (the old, wider arrangement).
  const stale = { arrangement: frame(0, 951), primary: frame(0, 475), secondary: frame(476, 475) };
  assert.deepEqual(splitPanes({ width: 669, frames: stale }), even);
  // iOS before 27.1: no arrangement, both children fill the same space.
  const stacked = { arrangement: frame(0, 669), primary: frame(0, 669), secondary: frame(0, 669) };
  assert.deepEqual(splitPanes({ width: 669, frames: stacked }), even);
  // Only part of the frames reported so far.
  assert.deepEqual(splitPanes({ width: 669, frames: { primary: frame(0, 334) } }), even);
  // A pane too narrow to use.
  const lopsided = { arrangement: frame(0, 669), primary: frame(0, 100), secondary: frame(100, 569) };
  assert.deepEqual(splitPanes({ width: 669, frames: lopsided }), even);
});

test('each pane only keeps the side insets of the edges it touches', () => {
  const outer = { top: 59, bottom: 34, left: 0, right: 84 };
  const local = { top: 113, bottom: 83, left: 0, right: 84 };
  const panes = paneInsets({ outer, local, width: 951, listEnd: 433.5, detailStart: 433.5 });
  // The list runs under the bars as before; the rail isn't beside it.
  assert.deepEqual(panes.list, { top: 59, bottom: 34, left: 0, right: 0 });
  // The detail pane sits between the bars and next to the rail.
  assert.deepEqual(panes.detail, { top: 0, bottom: 0, left: 0, right: 84 });
  // A rail on the left belongs to the list pane.
  const left = paneInsets({ outer: { ...outer, left: 84, right: 0 }, local: { ...local, left: 84, right: 0 }, width: 951, listEnd: 517.5, detailStart: 517.5 });
  assert.equal(left.list.left, 84);
  assert.equal(left.detail.left, 0);
});

test('folding with an item open pushes it (once) when the list is showing', () => {
  const selected = { roomId: 'r1' };
  // Unfolded: nothing to do.
  assert.deepEqual(listFoldStep({ wasSplit: true, split: true, selected, focused: true, pending: false }), { push: false, pending: false });
  // Folds: push.
  assert.deepEqual(listFoldStep({ wasSplit: true, split: false, selected, focused: true, pending: false }), { push: true, pending: false });
  // Next render, still folded: no second push.
  assert.deepEqual(listFoldStep({ wasSplit: false, split: false, selected, focused: true, pending: false }), { push: false, pending: false });
});

test('folding while the list is hidden pushes when it comes back', () => {
  const selected = { id: 'e1' };
  const folded = listFoldStep({ wasSplit: true, split: false, selected, focused: false, pending: false });
  assert.deepEqual(folded, { push: false, pending: true });
  // Back to the tab, still folded: push now.
  assert.deepEqual(listFoldStep({ wasSplit: false, split: false, selected, focused: true, pending: folded.pending }), { push: true, pending: false });
  // Unfolded again before returning: nothing pending any more.
  assert.deepEqual(listFoldStep({ wasSplit: false, split: true, selected, focused: false, pending: true }), { push: false, pending: false });
});

test('folding back from a night that opened by itself stays on the list (Duo N4)', () => {
  const selected = { id: 'e1' };
  const folded = listFoldStep({ wasSplit: true, split: false, selected, byItself: true, focused: true, pending: false });
  assert.deepEqual(folded, { push: false, pending: false });
  // Nor does it turn up later, on coming back to the tab.
  assert.deepEqual(listFoldStep({ wasSplit: false, split: false, selected, byItself: true, focused: true, pending: folded.pending }), { push: false, pending: false });
  // Tapped in the list: chosen, so it's pushed.
  assert.equal(listFoldStep({ wasSplit: true, split: false, selected: { id: 'e1' }, byItself: false, focused: true, pending: false }).push, true);
});

test('nothing is pushed without a selection or on first render', () => {
  assert.deepEqual(listFoldStep({ wasSplit: true, split: false, selected: null, focused: true, pending: false }), { push: false, pending: false });
  // Opening the tab folded with an old selection doesn't push it.
  assert.deepEqual(listFoldStep({ wasSplit: false, split: false, selected: { id: 'm1' }, focused: true, pending: false }), { push: false, pending: false });
});

test('a pushed item goes back beside its list once there is room', () => {
  assert.equal(shouldCollapseDetail({ split: true, focused: true, fromList: true, canGoBack: true }), true);
  // Still folded, opened from elsewhere (a notification, another screen),
  // covered by another screen, or nothing to go back to: stays put.
  assert.equal(shouldCollapseDetail({ split: false, focused: true, fromList: true, canGoBack: true }), false);
  assert.equal(shouldCollapseDetail({ split: true, focused: true, fromList: false, canGoBack: true }), false);
  assert.equal(shouldCollapseDetail({ split: true, focused: false, fromList: true, canGoBack: true }), false);
  assert.equal(shouldCollapseDetail({ split: true, focused: true, fromList: true, canGoBack: false }), false);
});

test('the largest text sizes get one column on the open Duo (round 3 F9)', () => {
  const open = { width: 669, height: 951, left: 0, right: 0 };
  assert.equal(canSplit({ ...open, fontScale: 1 }), true);
  assert.equal(canSplit({ ...open, fontScale: 1.3 }), true);
  assert.equal(canSplit({ ...open, fontScale: 3.1 }), false);
});

test('chats: never one the member didn’t choose, so nothing’s marked read by unfolding', () => {
  const rooms = [{ id: 'unread', unread: 3 }];
  // Unfolding on the list, or Chats opened for the first time unfolded.
  assert.equal(chatPane({ selected: null, rooms, status: 'ready' }), 'choose');
  assert.equal(chatPane({ selected: { roomId: 'a' }, rooms, status: 'ready' }), 'chat');
  assert.equal(chatPane({ selected: null, rooms: [], status: 'ready' }), 'none');
  // Not known yet: doesn't claim there are none.
  assert.equal(chatPane({ selected: null, rooms: [], status: 'connecting' }), null);
  assert.equal(chatPane({ selected: null, rooms: [], status: 'ready', configured: false }), null);
});

test('back to the list while folded forgets the chat; moving into the pane keeps it', () => {
  assert.equal(forgetDetail({ split: false, movedToPane: false }), true);
  assert.equal(forgetDetail({ split: true, movedToPane: true }), false);
  // Folded again just as it moved: it's still the one that's open.
  assert.equal(forgetDetail({ split: false, movedToPane: true }), false);
});

test('events: the pane opens something by itself only when nothing else is there', () => {
  const list = { split: true, focused: true, current: undefined, candidate: '{"id":"b"}', done: false };
  assert.equal(defaultDetailStep(list), 'open');
  // One pane, nothing to open yet, or already done once.
  assert.equal(defaultDetailStep({ ...list, split: false }), null);
  assert.equal(defaultDetailStep({ ...list, candidate: null }), null);
  assert.equal(defaultDetailStep({ ...list, done: true }), null);
});

test('unfolding with a night open keeps that night, not the default one', () => {
  // Folded: night A was pushed over the list, which never selected it.
  const unfolded = { split: true, candidate: '{"id":"b"}', done: false };
  // The night still covers the list: wait.
  assert.equal(defaultDetailStep({ ...unfolded, focused: false, current: undefined }), null);
  // It has put itself in the pane: that's the one, and nothing replaces it.
  assert.equal(defaultDetailStep({ ...unfolded, focused: false, current: { id: 'a' } }), 'done');
  assert.equal(defaultDetailStep({ ...unfolded, focused: true, current: { id: 'a' } }), 'done');
  // Closed later: the pane stays empty.
  assert.equal(defaultDetailStep({ ...unfolded, focused: true, current: null, done: true }), null);
});

test('folding: only the member’s own scrolling counts as scrolled', () => {
  const folded = 168; // bar and large title
  const open = 62; // bar only
  // Unfolding at the top: iOS moves the list from -168 to -62. Still at the top.
  assert.equal(keptDistance({ y: -open, inset: folded, scrolling: false, kept: 0 }), 0);
  assert.equal(keptDistance({ y: -open, inset: folded, scrolling: false, kept: undefined }), 0);
  // Scrolled down, then the same change: the distance stays.
  assert.equal(keptDistance({ y: 238, inset: folded, scrolling: false, kept: 300 }), 300);
  // A finger, or its glide.
  assert.equal(keptDistance({ y: 132, inset: folded, scrolling: true, kept: 0 }), 300);
  assert.equal(keptDistance({ y: -200, inset: folded, scrolling: true, kept: 300 }), 0);
  // A tap on the tab or the clock takes it to the top.
  assert.equal(keptDistance({ y: -folded, inset: folded, scrolling: false, kept: 300 }), 0);
  assert.equal(keptDistance({ y: -90, inset: folded, scrolling: false, kept: 300 }), 300);
  assert.equal(keptAtTop(undefined), true);
  assert.equal(keptAtTop(23), true);
  assert.equal(keptAtTop(24), false);
});

test('where a list rests is learned from the layout that settles it (Duo N1)', () => {
  // Opening: the bar, then the large title.
  const bar = restingInset({ y: -116, known: undefined, split: false, changed: false });
  assert.equal(bar, 116);
  assert.equal(restingInset({ y: -168, known: bar, split: false, changed: false }), 168);
  // Unfolding: iOS brings it up from the folded top, the last is the one.
  const passing = restingInset({ y: -168, known: undefined, split: true, changed: true });
  assert.equal(restingInset({ y: -62, known: passing, split: true, changed: true }), 62);
  // Folding: left at the open top, behind the taller bars. Not a resting place.
  assert.equal(restingInset({ y: -62, known: 168, split: false, changed: true }), 168);
  assert.equal(restingInset({ y: -62, known: undefined, split: false, changed: true }), undefined);
});

test('a list is put back after folding, and after unfolding unless iOS does it', () => {
  assert.equal(putBack({ split: false, solid: false, kept: 0 }), true);
  assert.equal(putBack({ split: false, solid: false, kept: 300 }), true);
  assert.equal(putBack({ split: true, solid: false, kept: 0 }), false);
  assert.equal(putBack({ split: true, solid: false, kept: 300 }), true);
  assert.equal(putBack({ split: true, solid: true, kept: 0 }), true);
});

test('folding a scrolled list keeps the small title until it is back at the top (Duo N1)', () => {
  assert.equal(keepsSmallTitle({ split: false, largeTitle: true, kept: 300 }), true);
  // At the top, or as good as: the large title, as before.
  assert.equal(keepsSmallTitle({ split: false, largeTitle: true, kept: 0 }), false);
  assert.equal(keepsSmallTitle({ split: false, largeTitle: true, kept: undefined }), false);
  // Unfolding, and lists that never have a large one (Admin's).
  assert.equal(keepsSmallTitle({ split: true, largeTitle: true, kept: 300 }), false);
  assert.equal(keepsSmallTitle({ split: false, largeTitle: false, kept: 300 }), false);

  assert.equal(backAtTop({ y: 184, inset: 116, scrolling: false }), false);
  assert.equal(backAtTop({ y: -92, inset: 116, scrolling: false }), false);
  assert.equal(backAtTop({ y: -116, inset: 116, scrolling: true }), false); // a finger is on it
  assert.equal(backAtTop({ y: -176, inset: 116, scrolling: false }), false); // pulled to refresh
  assert.equal(backAtTop({ y: -115.67, inset: 116, scrolling: false }), true);
});
