import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { pickerSays } from '../../lib/mentions';
import { colors, radius, ripple, space, type } from '../../theme';
import { Avatar } from '../Avatar';
import { Glass } from '../Glass';

// Who to mention, above the message box while "@…" is typed (at most 6
// people, src/lib/mentions.js): photo, name and handle. Sits in the layout
// rather than over it, so the keyboard and the last messages stay put around
// it, and scrolls when there isn't room (large text, landscape). It comes and
// goes as you type, so it doesn't animate.
//   people  [{ id, name, handle, photoUrl }]
//   onPick  (person) => void
export function MentionPicker({ people, onPick }) {
  const { height } = useWindowDimensions();
  // Typing goes on in the field, so VoiceOver and TalkBack are told that the
  // list opened, and who's in it as that changes: at once, over the letter
  // just typed, as a list that's changed since isn't worth hearing.
  const says = pickerSays(people);
  useEffect(() => {
    if (says) AccessibilityInfo.announceForAccessibilityWithOptions(says, { queue: false });
  }, [says]);
  if (!people.length) return null;
  return (
    <Glass style={styles.panel}>
      <ScrollView style={{ maxHeight: Math.round(height * 0.3) }} keyboardShouldPersistTaps="always">
        {people.map((person, i) => (
          <Pressable
            key={person.id}
            onPress={() => onPick(person)}
            android_ripple={ripple}
            style={({ pressed }) => [styles.row, pressed && process.env.EXPO_OS !== 'android' && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Mention ${person.name}${person.handle ? `, @${person.handle}` : ''}`}
          >
            <Avatar name={person.name} uri={person.photoUrl} size={32} />
            <View style={[styles.words, i > 0 && styles.line]}>
              <Text style={styles.name} numberOfLines={1}>
                {person.name}
              </Text>
              {person.handle ? (
                <Text style={styles.handle} numberOfLines={1}>
                  @{person.handle}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </Glass>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden', marginBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, minHeight: 48 },
  pressed: { backgroundColor: colors.cardPressed },
  // The name, then the handle beside it (under it when they don't both fit).
  words: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: space.sm,
    paddingRight: space.md,
    paddingVertical: space.xs
  },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairlineFaint },
  name: { ...type.callout, color: colors.text, fontWeight: '600', flexShrink: 1 },
  handle: { ...type.footnote, color: colors.textMuted, flexShrink: 1 }
});
