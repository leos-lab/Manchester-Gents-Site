import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, space } from '../../theme';
import { initials } from '../../lib/format';

const TINTS = ['#3c5272', '#4f6079', '#45506a'];

// One face: a round photo with a thin gold ring, the first name under it, and
// an optional second line ("4 nights").
function Face({ person, index, size, onPress }) {
  const first = String(person.name || '').split(/\s+/)[0] || person.name;
  return (
    <Pressable
      onPress={onPress ? () => onPress(person) : undefined}
      disabled={!onPress}
      style={({ pressed }) => [styles.face, { width: size + 8 }, pressed && styles.pressed]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[person.name, person.note].filter(Boolean).join(', ')}
    >
      <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: TINTS[index % 3] }]}>
        {person.avatarUrl ? (
          <Image source={{ uri: person.avatarUrl }} style={{ width: size, height: size }} contentFit="cover" transition={150} />
        ) : (
          <Text style={[styles.initials, { fontSize: size * 0.34 }]}>{initials(person.name)}</Text>
        )}
      </View>
      <Text style={styles.name} numberOfLines={1}>{first}</Text>
      {person.note ? <Text style={styles.note} numberOfLines={1}>{person.note}</Text> : null}
    </Pressable>
  );
}

// A wrapping row of members. After `max` faces the last place says
// "and 29 more" (tapping it calls onMore).
//   people  [{ id, name, avatarUrl, note? }]
//   total   how many there are in all (defaults to people.length)
export function Faces({ people = [], total, max = 8, size = 60, onPress, onMore }) {
  const count = Math.max(total ?? people.length, people.length);
  const overflow = count > max;
  const shown = overflow ? people.slice(0, Math.max(max - 1, 0)) : people.slice(0, max);
  const more = count - shown.length;
  return (
    <View style={styles.faces}>
      {shown.map((person, i) => (
        <Face key={person.id ?? i} person={person} index={i} size={size} onPress={onPress} />
      ))}
      {more > 0 ? (
        <Pressable
          onPress={onMore}
          disabled={!onMore}
          style={({ pressed }) => [styles.face, { width: size + 8 }, pressed && styles.pressed]}
          accessibilityRole={onMore ? 'button' : undefined}
          accessibilityLabel={`and ${more} more`}
        >
          <View style={[styles.disc, styles.moreDisc, { width: size, height: size, borderRadius: size / 2 }]}>
            <Text style={styles.moreCount}>+{more}</Text>
          </View>
          <Text style={styles.name} numberOfLines={1}>and {more} more</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg, rowGap: space.lg },
  face: { alignItems: 'center', gap: 6 },
  pressed: { opacity: 0.7 },
  disc: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 0 1.5px rgba(255, 212, 96, 0.35)'
  },
  initials: { color: colors.gold, fontWeight: '600' },
  moreDisc: { backgroundColor: 'rgba(247, 244, 237, 0.06)' },
  moreCount: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
  name: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  note: { color: 'rgba(247, 244, 237, 0.5)', fontSize: 12, marginTop: -4, textAlign: 'center' }
});
