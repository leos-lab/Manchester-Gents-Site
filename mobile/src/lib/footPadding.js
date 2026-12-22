import { createContext, use, useLayoutEffect } from 'react';
import { useKeyboardHandler, useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { footRoom } from './keyboardRoom';
import { space } from '../theme';

// The window's own bottom inset, for a screen that measures its own
// (ScreenInsets). The screen's can come out as nothing just after an iPhone
// Duo folds; what's under the window's home indicator is under the screen's.
export const WindowFoot = createContext(0);

// How much of the screen the keyboard takes up now, frame by frame, from the
// same events that move the screen (KeyboardRoom), so the two always agree.
function useKeyboardHeight() {
  const { height: atFirst } = useReanimatedKeyboardAnimation(); // negative
  const height = useSharedValue(0);
  useLayoutEffect(() => {
    height.set(Math.max(0, -atFirst.get()));
  }, [atFirst, height]);
  const follow = (event) => {
    'worklet';
    height.set(event.height);
  };
  useKeyboardHandler({ onMove: follow, onInteractive: follow, onEnd: follow }, []);
  return height;
}

// Bottom padding for a bar at the foot of a screen that rides the keyboard:
// clear of the home indicator (or the tab bar) at rest, a small gap once the
// keyboard covers that (footRoom, src/lib/keyboardRoom.js). `rest` is a plain
// number, so a new inset makes a new style at once (through a shared value,
// one that arrived after folding didn't show until the keyboard next moved).
export function useFootPadding(bottom, least = space.sm) {
  const rest = Math.max(bottom, use(WindowFoot), least);
  const keyboard = useKeyboardHeight();
  return useAnimatedStyle(() => ({ paddingBottom: footRoom({ rest, keyboard: keyboard.get(), gap: space.sm }) }), [rest]);
}
