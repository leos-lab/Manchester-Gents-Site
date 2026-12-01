import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { colors, fonts, space } from '../../theme';
import { CoverImage, coverOf } from './CoverImage';

// Thelorin's capitals sit high; a line height a little over the size keeps
// them from being clipped on iOS while reading as tight as the mock-up.
// A short window (the folded iPhone Duo's outer screen is 466pt tall) keeps
// it smaller so the sentence, sub line and buttons fit on the cover.
export function sentenceSize(width, height = Infinity) {
  if (height < 560) return width >= 600 ? 48 : 40;
  if (width >= 900) return 76;
  if (width >= 600) return 64;
  if (width >= 380) return 50;
  return 44;
}

// The one big sentence: Thelorin, cream (gold on the night itself).
export function NightSentence({ children, gold = false, size = 50, style, ...props }) {
  return (
    <Text
      accessibilityRole="header"
      style={[styles.sentence, { fontSize: size, lineHeight: Math.round(size * 1.02) }, gold && styles.gold, style]}
      {...props}
    >
      {children}
    </Text>
  );
}

// A cover's buttons: the first gold, the second outlined.
export function NightActions({ actions, onAction, style }) {
  if (!actions?.length) return null;
  return (
    <View style={[styles.actions, style]}>
      {actions.map((action, i) => (
        <Button
          key={action.key}
          title={action.label}
          variant={i === 0 ? 'primary' : 'outline'}
          onPress={() => onAction?.(action)}
          loading={action.loading}
          style={styles.action}
        />
      ))}
    </View>
  );
}

// Overlapping faces ("34 going").
export function FaceStack({ people, size = 32 }) {
  if (!people?.length) return null;
  return (
    <View style={styles.stack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {people.slice(0, 4).map((p, i) => (
        <View key={p.id ?? i} style={[styles.stackFace, { marginLeft: i ? -10 : 0, borderRadius: size / 2 + 2, zIndex: 10 - i }]}>
          <Avatar name={p.name} uri={p.avatarUrl} size={size} />
        </View>
      ))}
    </View>
  );
}

// Where things stand, beside or under the sentence.
export function CoverAside({ title, text, people, align = 'left' }) {
  if (!title && !text) return null;
  return (
    <View style={[styles.aside, align === 'right' && styles.asideRight]}>
      <FaceStack people={people} />
      {title ? <Text style={styles.asideTitle}>{title}</Text> : null}
      {text ? <Text style={styles.asideText}>{text}</Text> : null}
    </View>
  );
}

// A full-bleed cover with the night's words at its foot. It runs under the
// (transparent) navigation bar; the words keep clear of the side insets (the
// iPhone Duo's folded rail).
//   event, cover   the night (cover from the API wins over coverImageUrl)
//   height         the cover's height
//   width          the space it fills (window or pane), for the layout
//   aside          <CoverAside …/> (right-hand column on wide screens)
//   credit         "Cover: …", top right
//   children       the sentence, sub line and buttons
export function NightCover({ event, cover, height, width, aside, credit, children, topInset = 0 }) {
  const insets = useSafeAreaInsets();
  const wide = width >= 640;
  return (
    <View style={[styles.cover, { minHeight: height }]}>
      <CoverImage cover={coverOf(event, cover)} seed={event?.id || event?.title} tall={!wide} />
      {credit ? (
        <Text style={[styles.credit, { top: topInset + space.sm, right: space.xl + insets.right }]} numberOfLines={1}>
          {credit}
        </Text>
      ) : null}
      <View
        style={[
          styles.body,
          wide && styles.bodyWide,
          { paddingLeft: (wide ? 40 : 22) + insets.left, paddingRight: (wide ? 40 : 22) + insets.right, paddingTop: topInset + 48 }
        ]}
      >
        <View style={[styles.words, wide && { maxWidth: Math.min(width * 0.62, 760) }]}>{children}</View>
        {aside ? <View style={wide ? styles.asideColumn : null}>{aside}</View> : null}
      </View>
    </View>
  );
}

// The line under the sentence.
export function NightSub({ children, style }) {
  if (!children) return null;
  return <Text style={[styles.sub, style]}>{children}</Text>;
}

const styles = StyleSheet.create({
  cover: { position: 'relative', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: colors.navyDeep },
  credit: { position: 'absolute', color: 'rgba(247, 244, 237, 0.65)', fontSize: 12, maxWidth: '70%', textAlign: 'right' },
  body: { gap: space.lg, paddingBottom: 30 },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 40, paddingBottom: 44 },
  words: { gap: 0 },
  asideColumn: { width: 240, alignItems: 'flex-end' },
  sentence: { fontFamily: fonts.heading, color: colors.text, maxWidth: 680 },
  gold: { color: colors.gold },
  sub: { color: 'rgba(247, 244, 237, 0.75)', fontSize: 17, lineHeight: 25, marginTop: space.md, marginBottom: space.xl, maxWidth: 540 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { paddingHorizontal: 24 },
  stack: { flexDirection: 'row', marginBottom: space.sm },
  stackFace: { borderWidth: 2, borderColor: colors.navy },
  aside: { gap: 2 },
  asideRight: { alignItems: 'flex-end' },
  asideTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
  asideText: { color: colors.textMuted, fontSize: 15, lineHeight: 22 }
});
