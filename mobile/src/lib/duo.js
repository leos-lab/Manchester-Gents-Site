// Hooks for the list + detail layout (see src/lib/duoLayout.js for the rules
// and src/components/SplitView.js for the layout itself).
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canSplit, listFoldStep, shouldCollapseDetail } from './duoLayout';

// Whether this window has room for list and detail side by side. Call it from
// a screen, not from inside a pane (panes get their own insets).
export function useSplit() {
  const { width, height } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  return canSplit({ width, height, left, right });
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

// On the list screen: when the window folds (split -> single) with an item
// open in the detail pane, push it, so the folded phone keeps showing it.
// `href(selected)` gives the route to push.
export function useFoldToStack({ split, selected, href }) {
  const router = useRouter();
  const focused = useIsFocused();
  const state = useRef({ wasSplit: split, pending: false });
  useEffect(() => {
    const step = listFoldStep({ ...state.current, split, selected, focused });
    state.current = { wasSplit: split, pending: step.pending };
    if (step.push) router.push(href(selected));
    // href is a plain formatter; re-running for a new function would push twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split, selected, focused, router]);
}

// On a detail screen pushed from a list (its route has `pane=<list key>`):
// when the window unfolds, select this item in that list and go back to it,
// so it reopens in the detail pane beside the list.
export function useCollapseIntoSplit({ pane, selection }) {
  const router = useRouter();
  const focused = useIsFocused();
  const split = useSplit();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (!shouldCollapseDetail({ split, focused, fromList: Boolean(pane), canGoBack: router.canGoBack() })) return;
    done.current = true;
    setSelection(pane, selection);
    router.back();
    // selection is a fresh object each render; the item doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split, focused, pane, router]);
}

// A list's scroll position across a posture change (iPhone Duo folding,
// unfolding, half-open). The list sits under a see-through header with
// automatic insets, so its raw offset counts from above the header; when the
// header changes height (the folded rail has none on top, the open display a
// full one) the same raw offset shows the list further down, with the first
// section under the bar. This keeps the distance from the top of the list
// (offset + header height) per list, outside the layout, and puts it back
// once the layout has settled after `split` changes.
//   const kept = useKeptScroll('events', split);
//   <ScrollView ref={kept.ref} onScroll={kept.onScroll} scrollEventThrottle={32} …/>
const keptScroll = new Map();

export function useKeptScroll(key, split) {
  const headerHeight = useHeaderHeight();
  const header = useRef(headerHeight);
  header.current = headerHeight;
  const ref = useRef(null);
  const first = useRef(true);

  const onScroll = useCallback(
    (event) => {
      keptScroll.set(key, Math.max(0, event.nativeEvent.contentOffset.y + header.current));
    },
    [key]
  );

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const saved = keptScroll.get(key);
    if (saved == null) return undefined;
    // Two frames: the header and insets settle after the new layout.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const offset = saved - header.current;
        const list = ref.current;
        if (list?.scrollToOffset) list.scrollToOffset({ offset, animated: false });
        else list?.scrollTo?.({ y: offset, animated: false });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [key, split]);

  return { ref, onScroll };
}

// On a list + detail screen with nothing open yet: open `candidate` (a
// selection value, e.g. { id } or { roomId }) in the detail pane, so half the
// screen isn't an empty "Choose one" pane. Only while split, and once per
// list, so closing the pane again is respected.
const defaulted = new Set();

export function useDefaultSelection({ key, split, selected, select, candidate }) {
  const id = candidate ? JSON.stringify(candidate) : null;
  useEffect(() => {
    if (!split || selected || !id || defaulted.has(key)) return;
    defaulted.add(key);
    select(JSON.parse(id));
  }, [key, split, selected, select, id]);
}
