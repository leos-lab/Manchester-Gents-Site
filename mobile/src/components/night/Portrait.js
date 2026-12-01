import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, space } from '../../theme';
import { PressableScale } from '../Motion';

// The mock-up's portrait placeholders: a soft head-and-shoulders glow on navy,
// for members without a photo.
const PLACEHOLDERS = [
  'radial-gradient(26% 22% at 50% 38%, rgba(214,196,176,0.34), transparent 72%), radial-gradient(75% 42% at 50% 104%, rgba(118,134,162,0.5), transparent 72%), radial-gradient(55% 45% at 22% 12%, rgba(255,205,110,0.2), transparent 70%), linear-gradient(170deg, #3f506b, #1b2535)',
  'radial-gradient(26% 22% at 46% 37%, rgba(200,180,170,0.3), transparent 72%), radial-gradient(75% 42% at 46% 104%, rgba(104,112,134,0.55), transparent 72%), radial-gradient(50% 40% at 82% 18%, rgba(255,190,110,0.2), transparent 70%), linear-gradient(190deg, #4a5064, #1d2433)',
  'radial-gradient(26% 22% at 54% 40%, rgba(190,196,210,0.3), transparent 72%), radial-gradient(75% 42% at 54% 104%, rgba(92,110,140,0.5), transparent 72%), radial-gradient(50% 40% at 12% 70%, rgba(200,215,255,0.14), transparent 70%), linear-gradient(150deg, #384a64, #182131)',
  'radial-gradient(26% 22% at 50% 39%, rgba(220,200,170,0.32), transparent 72%), radial-gradient(75% 42% at 50% 104%, rgba(120,126,146,0.5), transparent 72%), radial-gradient(60% 45% at 72% 8%, rgba(255,212,96,0.2), transparent 70%), linear-gradient(175deg, #465269, #1c2433)'
];

function hash(text) {
  let h = 0;
  for (const c of String(text || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// A member on the wall: a 4:5 portrait with a thin gold edge, the name under
// it (a gold dot when you've been to a night together) and a second line.
export function Portrait({ member, note, met = false, width, onPress }) {
  const first = String(member.name || '').trim();
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.wrap, { width }]}
      accessibilityRole="button"
      accessibilityLabel={[first, met ? 'you’ve been to a night together' : null, note].filter(Boolean).join(', ')}
    >
      <View style={[styles.picture, { backgroundImage: PLACEHOLDERS[hash(member.id) % PLACEHOLDERS.length] }]}>
        {member.avatarUrl ? <Image source={{ uri: member.avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
      </View>
      <View style={styles.nameRow}>
        <Text style={styles.name} numberOfLines={1}>
          {first}
        </Text>
        {met ? <View style={styles.dot} /> : null}
      </View>
      {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
    </PressableScale>
  );
}

// The same portrait, larger, at the top of a member's profile.
export function BigPortrait({ member, width }) {
  return (
    <View style={[styles.picture, styles.big, { width, backgroundImage: PLACEHOLDERS[hash(member.id) % PLACEHOLDERS.length] }]}>
      {member.avatarUrl ? <Image source={{ uri: member.avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  picture: { aspectRatio: 4 / 5, borderRadius: 3, overflow: 'hidden', boxShadow: '0 0 0 1px rgba(255, 212, 96, 0.25)', marginBottom: space.sm },
  big: { marginBottom: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.gold },
  note: { color: colors.textMuted, fontSize: 13 }
});
