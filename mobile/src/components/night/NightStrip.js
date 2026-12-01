import { StyleSheet, Text, View } from 'react-native';
import { DISPLAY_MAX_SCALE, colors, radius, shadows, space, type } from '../../theme';
import { PressableScale } from '../Motion';
import { CoverImage, coverOf } from './CoverImage';

// An upcoming night as a strip with its own cover: the name in Thelorin, the
// date and venue under it, and where things stand on the right. A night with
// no venue yet is a plain strip. `big` for the next one in a list;
// `selected` when it's open beside the list (iPhone Duo unfolded), marked as
// the open chat is in the Chats list: a gold tint and a gold bar on the left.
// Inside a PreviewLink it takes the link's press, so it needs no onPress.
export function NightStrip({ event, when, status, big = false, selected = false, ...press }) {
  const plain = !event.location && !coverOf(event);
  return (
    <PressableScale
      {...press}
      accessibilityRole="button"
      accessibilityLabel={[event.title, when, status?.title, status?.text].filter(Boolean).join('. ')}
      accessibilityState={{ selected }}
      style={[styles.strip, big && styles.big, plain && styles.plain]}
    >
      {plain ? null : <CoverImage cover={coverOf(event)} seed={event.id} tone="strip" scale={0.7} />}
      <View style={styles.words}>
        <Text style={[styles.name, big && styles.nameBig, plain && styles.namePlain]} numberOfLines={2} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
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
      {selected ? <View pointerEvents="none" style={styles.selectedBar} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  strip: {
    minHeight: 112,
    borderRadius: radius.xs,
    borderCurve: 'continuous',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space.lg,
    paddingHorizontal: space.lgx,
    paddingVertical: 18,
    backgroundColor: colors.navyDeep
  },
  big: { minHeight: 180 },
  plain: { minHeight: 88, boxShadow: shadows.hairline },
  words: { flex: 1, gap: space.xs + space.xxs },
  name: { ...type.displayM, color: colors.gold },
  nameBig: { ...type.displayL },
  namePlain: { color: colors.text, fontSize: 30, lineHeight: 32 },
  when: { ...type.subhead, color: colors.text },
  status: { alignItems: 'flex-end', maxWidth: '42%' },
  statusTitle: { ...type.subhead, color: colors.text, fontWeight: '600', textAlign: 'right' },
  highlight: { color: colors.gold },
  statusText: { ...type.subhead, lineHeight: 20, color: colors.textMuted, textAlign: 'right' },
  selected: { ...StyleSheet.absoluteFill, backgroundColor: colors.goldTint },
  selectedBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: colors.gold }
});
