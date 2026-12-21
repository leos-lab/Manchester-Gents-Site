import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, portraitGlows, radius, shadows, space, type } from '../../theme';
import { Letter } from '../Avatar';
import { wallInitials } from '../../lib/format';
import { PressableScale } from '../Motion';

// The mock-up's portrait placeholders (src/theme.js portraitGlows): a soft
// head-and-shoulders glow on navy, for members without a photo.
const PLACEHOLDERS = portraitGlows;

function hash(text) {
  let h = 0;
  for (const c of String(text || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// A member on the wall: a 4:5 portrait with a thin gold edge, the name under
// it (a gold dot when you've been to a night together) and a second line.
// Without a photo: a smaller, square tile with two letters in Thelorin
// (wallInitials), so the faces lead and no two empty tiles read the same.
// Inside a PreviewLink it takes the link's press, so it needs no onPress.
export function Portrait({ member, note, met = false, width, ...press }) {
  // The wall's own name (the API falls back to the handle when names clash
  // or are only punctuation), else the name.
  const first = String(member.wallName || member.name || '').trim();
  return (
    <PressableScale
      {...press}
      // The portrait's gold ring sits outside the tile.
      ripple={false}
      style={[styles.wrap, { width }]}
      accessibilityRole="button"
      accessibilityLabel={[first, met ? 'you’ve been to a night together' : null, note].filter(Boolean).join(', ')}
    >
      <PortraitPicture member={member} width={width} compact />
      <View style={styles.nameRow}>
        <Text style={styles.name} numberOfLines={1}>
          {first}
        </Text>
        {met ? <View style={styles.dot} /> : null}
      </View>
      {note ? (
        <Text style={styles.note} numberOfLines={1}>
          {note}
        </Text>
      ) : null}
    </PressableScale>
  );
}

// The same portrait, larger, at the top of a member's profile.
export function BigPortrait({ member, width }) {
  return <PortraitPicture member={member} width={width} style={styles.big} />;
}

function PortraitPicture({ member, width, style, compact = false }) {
  const square = compact && !member.avatarUrl;
  return (
    <View
      style={[
        styles.picture,
        square && styles.square,
        { backgroundImage: PLACEHOLDERS[hash(member.id) % PLACEHOLDERS.length] },
        width ? { width } : null,
        style
      ]}
    >
      {member.avatarUrl ? (
        <Image source={{ uri: member.avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : width ? (
        compact ? (
          <Letter text={wallInitials(member)} size={width * 0.62} style={styles.letter} />
        ) : (
          <Letter name={member.name} size={width * 0.9} style={styles.letter} />
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xxs },
  picture: {
    aspectRatio: 4 / 5,
    borderRadius: radius.xs,
    borderCurve: 'continuous',
    overflow: 'hidden',
    boxShadow: shadows.goldRing,
    marginBottom: space.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  square: { aspectRatio: 1 },
  big: { marginBottom: 0 },
  letter: { opacity: 0.85 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { ...type.subhead, color: colors.text, fontWeight: '600', flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: radius.pill, backgroundColor: colors.gold },
  note: { ...type.footnote, color: colors.textMuted }
});
