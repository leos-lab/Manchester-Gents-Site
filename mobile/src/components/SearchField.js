import { useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { chatScreenOptions } from '../navigation';
import { useGutter } from '../lib/layout';
import { colors, MAX_CONTENT_WIDTH, radius, space, type } from '../theme';
import { Icon } from './Icon';

// Gold, not Android's teal. iOS takes the one colour for all three.
const TINT = process.env.EXPO_OS === 'android' ? { cursorColor: colors.gold, selectionHandleColor: colors.gold } : { selectionColor: colors.gold };

// A search field at the top of a page, over its list, for screens pushed over
// the tabs (chat search, Members). Never `headerSearchBarOptions` there: iOS
// shows the navigation bar as a header search closes, and the tabs below have
// none of their own, so leaving put a black "(tabs)" bar over every tab until
// the app was started again. react-native-screens knows (hideHeaderIfNecessary
// in RNSScreen.mm), but only hides it again on the way in, not on Back.
//   label     what a screen reader calls it
//   inputRef  the text field's own ref
//   maxWidth  the page's content width, so their edges line up
// The rest goes to the text field; onChangeText('') is the cross.
export function SearchField({ label, inputRef, value, onChangeText, maxWidth = MAX_CONTENT_WIDTH, gutter = space.lg, ...props }) {
  const own = useRef(null);
  const ref = inputRef || own;
  const sides = useGutter(gutter);
  return (
    <View style={[styles.place, sides, { maxWidth }]}>
      <View style={styles.field}>
        <Icon name="magnifyingglass" size={18} color={colors.textMuted} />
        <TextInput
          ref={ref}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={label}
          {...TINT}
          {...props}
        />
        {value ? (
          <Pressable
            onPress={() => {
              onChangeText('');
              ref.current?.focus();
            }}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Clear the search"
          >
            <Icon name="xmark.circle.fill" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// The header of a page with one: solid, as a chat's is, so the field sits
// right under it. Swiping back works from anywhere, as on other pages.
export const searchPageOptions = { ...chatScreenOptions, fullScreenGestureEnabled: undefined };

const styles = StyleSheet.create({
  place: { width: '100%', alignSelf: 'center', paddingTop: space.xs, paddingBottom: space.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.card
  },
  input: { ...type.callout, flex: 1, color: colors.text, paddingVertical: space.sm }
});
