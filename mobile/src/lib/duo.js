// Hooks for the list + detail layout (see src/lib/duoLayout.js for the rules
// and src/components/SplitView.js for the layout itself).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useIsFocused, useNavigation, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backAtTop, canSplit, defaultDetailStep, forgetDetail, keepsSmallTitle, keptAtTop, keptDistance, listFoldStep, putBack, restingInset, shouldCollapseDetail } from './duoLayout';
import { colors } from '../theme';

// Whether this window has room for list and detail side by side. Call it from
// a screen, not from inside a pane (panes get their own insets).
export function useSplit() {
  const { width, height, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  return canSplit({ width, height, left, right, fontScale });
}

// The open chat, event or member for each list ('chats', 'events',
// 'members'). It lives outside the screens so it survives folding, the list
// re-rendering as one pane or two, and a pushed detail going back into the
// pane. Values are route params, e.g. { roomId } or { id }.
const selections = new Map();
const listeners = new Set();

export function setSelection(key, value) {
  if (selections.get(key) === value) return;
  selections.set(key, value);
  listeners.forEach((listener) => listener());
}

// Signing out: the next member shouldn't find the last one's chat open.
export function clearSelections() {
  selections.clear();
  keptScroll.clear();
  restingInsets.clear();
  defaulted.clear();
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSelection(key) {
  const value = useSyncExternalStore(subscribe, () => selections.get(key) ?? null);
  const select = useCallback((next) => setSelection(key, next), [key]);
  return [value, select];
}

// A selection the app made to fill the pane, not one the member chose. The
// same item tapped in the list is a new value, so it counts as chosen.
const byItself = new WeakSet();
export function openedByItself(value) {
  byItself.add(value);
  return value;
}

// On the list screen: when the window folds (split -> single) with an item
// open in the detail pane, push it, so the folded phone keeps showing it
// (unless it opened by itself: then the member was on the list, and stays
// there). `href(selected)` gives the route to push.
export function useFoldToStack({ split, selected, href }) {
  const router = useRouter();
  const focused = useIsFocused();
  const state = useRef({ wasSplit: split, pending: false });
  useEffect(() => {
    const step = listFoldStep({ ...state.current, split, selected, byItself: Boolean(selected) && byItself.has(selected), focused });
    state.current = { wasSplit: split, pending: step.pending };
    if (step.push) router.push(href(selected));
    // href is a plain formatter; re-running for a new function would push twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split, selected, focused, router]);
}

// On a detail screen pushed from a list (its route has `pane=<list key>`):
// when the window unfolds, select this item in that list and go back to it,
// so it reopens in the detail pane beside the list. With `forget`, going back
// to the list while folded closes it for good (chats: an old one reopened by
// unfolding would be marked read).
export function useCollapseIntoSplit({ pane, selection, forget = false }) {
  const router = useRouter();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const split = useSplit();
  const done = useRef(false);
  const splitRef = useRef(split);
  splitRef.current = split;
  useEffect(
    () => () => {
      if (forget && pane && forgetDetail({ split: splitRef.current, movedToPane: done.current })) setSelection(pane, null);
    },
    [forget, pane]
  );
  // Worked out while rendering, so the screen can draw nothing at full width
  // for the moment before it's popped (unfolding flashed the pushed chat
  // across the whole open display, then animated a pop: round 3 M2).
  const collapsing = done.current || shouldCollapseDetail({ split, focused, fromList: Boolean(pane), canGoBack: router.canGoBack() });
  // A layout effect, so the placeholder and the options go in the same
  // commit; the pop waits a frame for the options (popping straight away
  // still slid, with the back chevron over the list's title: M2).
  useLayoutEffect(() => {
    if (done.current) return;
    if (!shouldCollapseDetail({ split, focused, fromList: Boolean(pane), canGoBack: router.canGoBack() })) return;
    done.current = true;
    setSelection(pane, selection);
    // No pop animation: the item is already showing in the pane beside the
    // list. No back button either, so none shows over the list's title.
    navigation.setOptions({ animation: 'none', headerBackVisible: false });
    requestAnimationFrame(() => router.back());
    // selection is a fresh object each render; the item doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split, focused, pane, router]);
  return collapsing;
}

// What a pushed detail draws while it's moving back into the pane.
export function CollapsingPlaceholder() {
  return <View style={{ flex: 1, backgroundColor: colors.navy }} />;
}

// A list's scroll position across a posture change (iPhone Duo folding,
// unfolding, half-open). The list sits under a see-through header with
// automatic insets, so its raw offset counts from above the bars: at rest at
// the top it is minus the list's adjusted top inset. That inset is the
// header plus, when the large title is showing (the folded display), the
// large title's band, which useHeaderHeight() leaves out, so adding the
// header height alone put the list back about one band (~60pt) off (N9).
// So the hook learns the real resting inset for each layout from the scroll
// view itself (the offset iOS sets when the list settles at its top: the
// first event after it lays out, or the end of a flick back to the top),
// and keeps the distance from the top of the list (offset + that inset) per
// list, outside the layout. After `split` changes it puts the same distance
// back once the layout has settled, with the new layout's inset (the header
// height until it has been seen).
//
// It has to stay the same list throughout. The navigation bar follows the
// scroll view it found when the screen opened; given a new one after folding,
// it kept the old one's state, a large title pinned over a lighter band, until
// the app was restarted (Duo N1).
//
// `solid`: the header is solid while split (listHeaderOptions in
// navigation.js), so the list starts below it and rests at 0.
// `largeTitle: false`: the list has a small title in one pane too (Admin's).
// `kept.largeTitle`: whether the large title may show in one pane now; for
// listHeaderOptions. Folded while scrolled, the title stays small until the
// list is back at its top (keepsSmallTitle in duoLayout.js).
//   const kept = useKeptScroll('events', split, { solid: true });
//   <Stack.Screen options={listHeaderOptions(split, kept.largeTitle)} />
//   <ScrollView ref={kept.ref} {...kept.scrollProps} scrollEventThrottle={32} …/>
const keptScroll = new Map();
const LARGE_TITLE_BAND = 52;
const restingInsets = new Map(); // `${key}:${split}` -> the inset seen at rest

export function useKeptScroll(key, split, { solid = false, largeTitle = true } = {}) {
  const headerHeight = useHeaderHeight();
  const header = useRef(headerHeight);
  header.current = headerHeight;
  const ref = useRef(null);
  const first = useRef(true);
  // A page opened again starts at its top, wherever it was left last time.
  useState(() => keptScroll.delete(key));
  // Decided in the same render as the fold, so the large title never shows.
  const [title, setTitle] = useState({ split, small: false });
  if (title.split !== split) {
    setTitle({ split, small: keepsSmallTitle({ split, largeTitle: largeTitle && process.env.EXPO_OS === 'ios', kept: keptScroll.get(key) }) });
  }
  const layout = `${key}:${split ? 'split' : title.small ? 'small' : 'single'}`;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  // Until someone drags it, a scroll event is iOS settling the list at rest.
  const touched = useRef(false);
  const restoring = useRef(false);
  // A finger is scrolling it, or it's still gliding from one.
  const scrolling = useRef(false);

  // Folded or unfolded since the list opened.
  const changed = useRef(false);
  const solidRef = useRef(false);
  solidRef.current = solid && split;
  const band = largeTitle ? LARGE_TITLE_BAND : 0;

  // Not seen yet: the header, plus the large title's band in one pane (the
  // lists using this show a large title only when not split), which
  // useHeaderHeight() leaves out (round 3 M1: "Coming up" landed under it).
  const inset = () =>
    solidRef.current ? 0 : (restingInsets.get(layoutRef.current) ?? header.current + (layoutRef.current.endsWith(':single') ? band : 0));

  // Back at the top under a small title: time for the large one. The list is
  // then put back under it, as after folding (`layout` changes).
  const offset = useRef(null);
  const settle = useCallback(
    (y) => {
      offset.current = y;
      if (!layoutRef.current.endsWith(':small') || !backAtTop({ y, inset: header.current, scrolling: scrolling.current })) return;
      keptScroll.set(key, 0);
      setTitle({ split: false, small: false });
    },
    [key]
  );
  // The bar can finish growing back after the list has stopped.
  useEffect(() => {
    if (offset.current != null) settle(offset.current);
  }, [headerHeight, settle]);

  const onScroll = useCallback(
    (event) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const y = contentOffset.y;
      // Put back further than this layout goes: to its end instead (iOS
      // allows any offset, for the ones near the top: see scrollProps).
      if (restoring.current && y > 0 && y > contentSize.height - layoutMeasurement.height) {
        restoring.current = false;
        touched.current = true; // where it goes now isn't the top
        ref.current?.scrollToEnd?.({ animated: false });
        return;
      }
      // Under a small title the inset is the header's height: nothing to learn.
      const small = layoutRef.current.endsWith(':small');
      if (!small && !touched.current && !restoring.current && y <= 0 && keptAtTop(keptScroll.get(key))) {
        const seen = restingInset({
          y,
          known: restingInsets.get(layoutRef.current),
          split: layoutRef.current.endsWith(':split'),
          changed: changed.current
        });
        if (seen != null) restingInsets.set(layoutRef.current, seen);
      }
      keptScroll.set(key, keptDistance({ y, inset: inset(), scrolling: scrolling.current, kept: keptScroll.get(key) }));
      settle(y);
    },
    // inset() reads refs, and `largeTitle`, which doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, settle]
  );

  const onScrollBeginDrag = useCallback(() => {
    touched.current = true;
    restoring.current = false;
    scrolling.current = true;
  }, []);
  // Let go: over, unless it glides on.
  const onScrollEndDrag = useCallback(
    (event) => {
      scrolling.current = false;
      settle(event.nativeEvent.contentOffset.y);
    },
    [settle]
  );
  const onMomentumScrollBegin = useCallback(() => {
    if (touched.current) scrolling.current = true;
  }, []);

  // A flick that ends at the top (not a pull to refresh, which stops lower):
  // that offset is the resting inset.
  const onMomentumScrollEnd = useCallback((event) => {
    scrolling.current = false;
    const y = event.nativeEvent.contentOffset.y;
    if (layoutRef.current.endsWith(':small')) return settle(y);
    const known = restingInsets.get(layoutRef.current);
    if (y <= 0 && (known == null || Math.abs(-y - known) < 120)) restingInsets.set(layoutRef.current, -y);
  }, [settle]);

  // A tap on the clock, once it has arrived: scroll events are throttled, so
  // the last one can be short of the top. It also cuts off a glide.
  const onScrollToTop = useCallback(
    (event) => {
      scrolling.current = false;
      onScroll(event);
    },
    [onScroll]
  );

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    touched.current = false;
    scrolling.current = false;
    restoring.current = false;
    changed.current = true;
    const saved = keptScroll.get(key) ?? 0;
    if (!putBack({ split, solid: solidRef.current, kept: saved })) return undefined;
    // Two frames: the header and insets settle after the new layout (and
    // iOS's own settling event, if any, teaches this layout's inset).
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (scrolling.current) return; // already being scrolled again
        restoring.current = true;
        const y = saved - inset();
        const list = ref.current;
        if (list?.scrollToOffset) list.scrollToOffset({ offset: y, animated: false });
        else list?.scrollTo?.({ y, animated: false });
      });
    });
    return () => cancelAnimationFrame(frame);
    // inset() reads refs only; `layout` changes with `split` too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, layout]);

  return {
    ref,
    onScroll,
    largeTitle: largeTitle && !title.small,
    scrollProps: {
      onScroll,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
      onScrollToTop,
      // Near the top the offset is negative (the list runs under the bar),
      // and without this iOS puts the list at 0 instead, behind the header.
      scrollToOverflowEnabled: true
    }
  };
}

// On a list + detail screen with nothing open yet: open `candidate` (a
// selection value, e.g. { id } or { roomId }) in the detail pane, so half the
// screen isn't an empty "Choose one" pane. Only while split, and once per
// list, so closing the pane again is respected. The rule is
// defaultDetailStep (src/lib/duoLayout.js).
const defaulted = new Set();

export function useDefaultSelection({ key, split, selected, select, candidate }) {
  const focused = useIsFocused();
  const id = candidate ? JSON.stringify(candidate) : null;
  useEffect(() => {
    // The store as it is now: `selected` is from the last render.
    const step = defaultDetailStep({ split, focused, current: selections.get(key), candidate: id, done: defaulted.has(key) });
    if (step) defaulted.add(key);
    if (step === 'open') select(openedByItself(JSON.parse(id)));
  }, [key, split, focused, selected, select, id]);
}
