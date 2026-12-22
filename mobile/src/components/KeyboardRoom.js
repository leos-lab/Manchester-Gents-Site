import { useCallback, useEffect, useRef } from 'react';
import { findNodeHandle } from 'react-native';
import { useNavigation } from 'expo-router';
import {
  KeyboardAvoidingView,
  KeyboardControllerNative,
  KeyboardEvents,
  useReanimatedKeyboardAnimation,
  useWindowDimensions
} from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { keyboardOverlap } from '../lib/keyboardRoom';

// A screen that keeps its foot (a chat's message box) above the keyboard,
// moving with it, wherever the screen sits: under a header, above a tab bar
// or in an iPhone Duo's pane.
//
// Android has its own. KeyboardAvoidingView measures where it is once, as it's
// laid out, which there is before the header has been given its place above
// it. It took itself to start at the top of the screen, and so left the
// message box behind the keyboard by exactly the height of the status bar and
// header, in every chat (F8). This one measures again once the screen has
// arrived and each time the keyboard comes up.
export const KeyboardRoom = process.env.EXPO_OS === 'android' ? AndroidKeyboardRoom : SystemKeyboardRoom;

function SystemKeyboardRoom({ style, children }) {
  return (
    <KeyboardAvoidingView style={style} behavior="padding" automaticOffset>
      {children}
    </KeyboardAvoidingView>
  );
}

function AndroidKeyboardRoom({ style, children }) {
  const ref = useRef(null);
  const navigation = useNavigation();
  const { height: screen } = useWindowDimensions();
  const keyboard = useReanimatedKeyboardAnimation();
  const bottom = useSharedValue(null);

  // Where the screen really is, from Android itself.
  const measure = useCallback(() => {
    const tag = findNodeHandle(ref.current);
    if (tag == null) return;
    KeyboardControllerNative.viewPositionInWindow(tag)
      .then(({ y, height }) => height > 0 && bottom.set(y + height))
      .catch(() => {}); // gone, or not there yet
  }, [bottom]);

  useEffect(() => {
    const subscriptions = [
      navigation.addListener('transitionEnd', measure),
      ...['keyboardWillShow', 'keyboardDidShow'].map((name) => {
        const subscription = KeyboardEvents.addListener(name, measure);
        return () => subscription.remove();
      })
    ];
    return () => subscriptions.forEach((off) => off());
  }, [navigation, measure]);

  const room = useAnimatedStyle(() => ({
    paddingBottom: keyboardOverlap({ bottom: bottom.get(), screen, keyboard: -keyboard.height.get() })
  }), [screen]);

  return (
    <Animated.View ref={ref} style={[style, room]} onLayout={measure} collapsable={false}>
      {children}
    </Animated.View>
  );
}
