import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { PressableScale } from '../Motion';
import { CoverImage, coverOf } from './CoverImage';

// An upcoming night as a strip with its own cover: the name in Thelorin, the
// date and venue under it, and where things stand on the right. A night with
// no venue yet is a plain strip. `big` for the next one in a list;
// `selected` when it's open beside the list (iPhone Duo unfolded).
export function NightStrip({ event, when, status, big = false, selected = false, onPress }) {
  const plain = !event.location && !event.coverImageUrl;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[event.title, when, status?.title, status?.text].filter(Boolean).join('. ')}
      accessibilityState={{ selected }}
      style={[styles.strip, big && styles.big, plain && styles.plain]}
    >
      {plain ? null : <CoverImage cover={coverOf(event)} seed={event.id} tone="strip" scale={0.7} />}
      <View style={styles.words}>
        <Text style={[styles.name, big && styles.nameBig, plain && styles.namePlain]} numberOfLines={2}>
          {event.title}
        </Text>
        {when ? <Text style={styles.when}>{when}</Text> : null}
      </View>
      {status?.title || status?.text ? (
        <View style={styles.status}>
          {status.title ? <Text style={[styles.statusTitle, status.highlight && styles.highlight]}>{status.title}</Text> : null}
          {status.text ? <Text style={styles.statusText}>{status.text}</Text> : null}
        </View>
      ) : null}
      {selected ? <View pointerEvents="none" style={styles.selected} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  strip: {
    minHeight: 112,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space.lg,
    paddingHorizontal: 20,
    paddingVertical: 18,
    backgroundColor: colors.navyDeep
  },
  big: { minHeight: 180 },
  plain: { minHeight: 88, boxShadow: 'inset 0 0 0 1px rgba(247, 244, 237, 0.14)' },
  words: { flex: 1, gap: 6 },
  name: { fontFamily: fonts.heading, color: colors.gold, fontSize: 34, lineHeight: 36 },
  nameBig: { fontSize: 44, lineHeight: 46 },
  namePlain: { color: colors.text, fontSize: 30, lineHeight: 32 },
  when: { color: colors.text, fontSize: 15, lineHeight: 21 },
  status: { alignItems: 'flex-end', maxWidth: '42%' },
  statusTitle: { color: colors.text, fontSize: 15, fontWeight: '600', textAlign: 'right' },
  highlight: { color: colors.gold },
  statusText: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: 'right' },
  selected: { ...StyleSheet.absoluteFill, borderRadius: 3, borderWidth: 2, borderColor: colors.gold }
});
