import { useId, useMemo } from 'react';
import { InputAccessoryView, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, space, type } from '../theme';

// A "Done" bar above the iPhone keyboard to put it away. Each text field gets
// its own bar (that also works inside sheets): spread `inputProps` onto the
// TextInput and render `bar` next to it. Android has its own close key.
//
// The bar is built once per field: re-rendering it on every keystroke makes
// iOS reload the keyboard, which flickers the bar, jumps the screen and flips
// the keyboard back from numbers to letters after each character.
export function useKeyboardDone() {
  const id = `keyboard-done-${useId()}`;
  return useMemo(() => {
    if (process.env.EXPO_OS !== 'ios') return { inputProps: {}, bar: null };
    return {
      inputProps: { inputAccessoryViewID: id },
      // The bar shows above the keyboard, but an empty view of its size stays
      // here, at the top of its container and over the field: taps went to
      // that, so a field couldn't be opened again once its keyboard had
      // closed. The wrapper lets them through.
      bar: (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <InputAccessoryView nativeID={id}>
            <View style={styles.bar}>
              <Pressable onPress={Keyboard.dismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hide keyboard">
                <Text style={styles.done}>Done</Text>
              </Pressable>
            </View>
          </InputAccessoryView>
        </View>
      )
    };
  }, [id]);
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    backgroundColor: colors.slate,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border
  },
  done: { ...type.headline, color: colors.gold }
});
