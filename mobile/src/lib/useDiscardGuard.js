import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { usePreventRemove } from 'expo-router';
import { Alert } from './alert';
import { leaveRule } from './leaveRule';

// Asks before a form with unsaved changes closes, however it's closed:
// Cancel, a swipe down or Android's back. While `busy` (saving or sending) it
// stays open, unless that seems stuck (leaveRule.js).
//   const leave = useDiscardGuard(dirty, { busy, message: 'What you’ve changed won’t be saved.' });
// To close the form yourself (saved, say): if (leave()) router.back();
// leave() is false when the form has already closed, so a slow save doesn't
// also close the screen under it.
export function useDiscardGuard(dirty, { title = 'Discard your changes?', message, busy = false }) {
  const [leaving, setLeaving] = useState(false);
  const closed = useRef(false);
  const since = useRef(0); // when the save under way started
  useLayoutEffect(() => {
    if (busy) since.current = Date.now();
  }, [busy]);
  useLayoutEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const release = usePreventRemove((dirty || busy) && !leaving, ({ repeat }) => {
    const rule = leaveRule({ busy, since: since.current, now: Date.now() });
    if (rule === 'ignore') return;
    const slow = rule === 'slow';
    Alert.alert(slow ? 'This is taking a while' : title, slow ? 'If you leave now, it may still go through. Check before you try again.' : message, [
      { text: slow ? 'Keep waiting' : 'Keep editing', style: 'cancel' },
      {
        text: slow ? 'Leave' : 'Discard',
        style: 'destructive',
        onPress: () => {
          // It finished, and closed the form, while this was being asked.
          if (closed.current) return;
          closed.current = true;
          setLeaving(true);
          repeat();
        }
      }
    ]);
  });
  return useCallback(() => {
    if (closed.current) return false;
    closed.current = true;
    setLeaving(true);
    release();
    return true;
  }, [release]);
}
