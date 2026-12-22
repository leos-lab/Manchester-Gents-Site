import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useNavigation, usePreventRemove, useRoute } from 'expo-router';
import { Alert } from './alert';
import { leaveOnce, ownBack } from './leaveRule';

// Asks before a form with unsaved changes closes, however it's closed:
// Cancel, a swipe down or Android's back. While `busy` (saving or sending) it
// stays open, unless that seems stuck (leaveRule.js, which also makes sure
// there's one question at a time and the form closes once).
//   const leave = useDiscardGuard(dirty, { busy, message: 'What you’ve changed won’t be saved.' });
// To close the form yourself (saved, say): if (leave()) router.back();
// leave() is false when the form has already closed, so a slow save doesn't
// also close the screen under it. `stay` and `go` name the two buttons.
export function useDiscardGuard(dirty, { title = 'Discard your changes?', message, busy = false, stay = 'Keep editing', go = 'Discard' }) {
  const navigation = useNavigation();
  const route = useRoute();
  const [leaving, setLeaving] = useState(false);
  const [once] = useState(leaveOnce);
  const since = useRef(0); // when the save under way started
  useLayoutEffect(() => {
    if (busy) since.current = Date.now();
  }, [busy]);
  useLayoutEffect(() => {
    once.opened();
    return () => once.gone();
  }, [once]);

  const release = usePreventRemove((dirty || busy) && !leaving, ({ data }) => {
    const rule = once.back({ busy, since: since.current, now: Date.now() });
    if (!rule) return;
    // Android gives the keyboard back to the field as the question closes, in
    // the same moment as the screen goes. Put it away first.
    if (process.env.EXPO_OS === 'android') Keyboard.dismiss();
    const slow = rule === 'slow';
    Alert.alert(slow ? 'This is taking a while' : title, slow ? 'If you leave now, it may still go through. Check before you try again.' : message, [
      { text: slow ? 'Keep waiting' : stay, style: 'cancel', onPress: once.stay },
      {
        text: slow ? 'Leave' : go,
        style: 'destructive',
        onPress: () => {
          // It finished, and closed the form, while this was being asked.
          if (!once.leave()) return;
          setLeaving(true);
          release();
          navigation.dispatch(ownBack(data.action, { source: route.key, stack: navigation.getState() }));
        }
      }
    ]);
  });
  return useCallback(() => {
    if (!once.leave()) return false;
    setLeaving(true);
    release();
    return true;
  }, [once, release]);
}
