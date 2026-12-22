import { useCallback, useState } from 'react';
import { usePreventRemove } from 'expo-router';
import { Alert } from './alert';

// Asks before a form with unsaved changes closes, however it's closed:
// Cancel, a swipe down or Android's back.
//   const leave = useDiscardGuard(dirty, { message: 'What you’ve changed won’t be saved.' });
// Call leave() just before closing the form yourself (saved, say).
export function useDiscardGuard(dirty, { title = 'Discard your changes?', message }) {
  const [leaving, setLeaving] = useState(false);
  const release = usePreventRemove(dirty && !leaving, ({ repeat }) => {
    Alert.alert(title, message, [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          repeat();
        }
      }
    ]);
  });
  return useCallback(() => {
    setLeaving(true);
    release();
  }, [release]);
}
