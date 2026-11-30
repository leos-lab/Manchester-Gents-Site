// Hooks for the list + detail layout (see src/lib/duoLayout.js for the rules
// and src/components/SplitView.js for the layout itself).
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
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
