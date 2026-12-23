import { cloneElement, isValidElement } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { colors, DISPLAY_MAX_SCALE, fonts, space, type } from '../../theme';
import { coverStart } from '../../lib/fit';
import { CoverImage, coverOf, WIDE_COVER } from './CoverImage';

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
      maxFontSizeMultiplier={DISPLAY_MAX_SCALE}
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

// Overlapping faces, beside "34 going".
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

// Where things stand, beside or under the sentence. `link` adds a quiet
// action under it ({ label, onPress }), e.g. "Give your place back".
export function CoverAside({ title, text, people, link, align = 'left' }) {
  if (!title && !text) return null;
  return (
    <View style={[styles.aside, align === 'right' && styles.asideRight]}>
      <FaceStack people={people} />
      {title ? <Text style={[styles.asideTitle, align === 'right' && styles.right]}>{title}</Text> : null}
      {text ? <Text style={[styles.asideText, align === 'right' && styles.right]}>{text}</Text> : null}
      {link ? (
        <Text style={[styles.asideLink, align === 'right' && styles.right]} onPress={link.onPress} accessibilityRole="button" suppressHighlighting={false}>
          {link.label}
        </Text>
      ) : null}
    </View>
  );
}

// The words and the aside sit side by side when the cover's usable width
// (between its side insets) has room for both: a 320pt column of words, the
// 240pt aside, the gap and the padding. Narrower, they stack.
export const COVER_SIDE_BY_SIDE = 320 + 240 + 40 + 80;

// A full-bleed cover with the night's words at its foot. The photo runs
// under the (transparent) navigation bar and any side bar; the words, the
// aside and the credit keep clear of the side insets (the iPhone Duo's
// folded rail, or its vertical tab bar when open in landscape). Screens that
// run under the bars wrap themselves in ScreenInsets so these insets include
// the bars.
//   event, cover   the night (cover from the API wins over the night's own)
//   height         the cover's least height (it grows with its words)
//   width          the space it fills (window or pane)
//   aside          <CoverAside …/> (right-hand column when there's room)
//   credit         "Cover: …", at the foot on the right, clear of the status
//                  bar and the bars (defaults to the cover's own credit;
//                  false for none)
//   column         how wide the centred column under the cover is, its side
//                  padding included: on a wide window the words line up with it
//   children       the sentence, sub line and buttons
export function NightCover({ event, cover, height, width, aside, credit, children, column, topInset = 0 }) {
  const insets = useSafeAreaInsets();
  // At large text sizes the credit goes under the buttons, in the flow, so
  // it can't be drawn over them (F9).
  const { fontScale } = useWindowDimensions();
  const creditInFlow = fontScale > 1.3;
  const usable = width - insets.left - insets.right;
  const wide = usable >= COVER_SIDE_BY_SIDE;
  const picture = coverOf(event, cover);
  const line = credit === false ? null : credit || picture?.credit || null;
  const pad = wide ? space.gutterWide : space.gutter;
  const start = column ? coverStart({ width, left: insets.left, pad, column, columnPad: space.gutter }) : pad + insets.left;
  return (
    <View style={[styles.cover, { minHeight: height }]}>
      <CoverImage cover={picture} seed={event?.id || event?.title} tall={!wide} side={usable >= WIDE_COVER} />
      {line && !creditInFlow ? (
        <Text style={[styles.credit, { bottom: space.sm, right: pad + insets.right }]} numberOfLines={1}>
          {line}
        </Text>
      ) : null}
      <View
        style={[
          styles.body,
          wide && styles.bodyWide,
          { paddingLeft: start, paddingRight: pad + insets.right, paddingTop: topInset + 48 }
        ]}
      >
        <View style={[styles.words, wide && { flex: 1, maxWidth: 760 }]}>{children}</View>
        {/* The aside lines up with the side it sits on: right beside the
            words, left under them. */}
        {aside ? (
          <View style={wide ? styles.asideColumn : null}>{isValidElement(aside) ? cloneElement(aside, { align: wide ? 'right' : 'left' }) : aside}</View>
        ) : null}
        {line && creditInFlow ? <Text style={styles.creditFlow}>{line}</Text> : null}
      </View>
    </View>
  );
}

// A night's one-liner: a subtitle between its name and the details.
export function NightTagline({ children }) {
  if (!children) return null;
  return <Text style={styles.tagline}>{children}</Text>;
}

// The line under the sentence.
export function NightSub({ children, style }) {
  if (!children) return null;
  return <Text style={[styles.sub, style]}>{children}</Text>;
}

const styles = StyleSheet.create({
  cover: { position: 'relative', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: colors.navyDeep },
  credit: { position: 'absolute', ...type.caption, color: colors.textMuted, maxWidth: '70%', textAlign: 'right' },
  creditFlow: { ...type.caption, color: colors.textMuted },
  body: { gap: space.lg, paddingBottom: space.xxxl },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.xxxl, paddingBottom: 48 },
  words: { gap: 0 },
  asideColumn: { width: 240, alignItems: 'flex-end' },
  sentence: { fontFamily: fonts.heading, color: colors.text, maxWidth: 680 },
  gold: { color: colors.gold },
  tagline: { ...type.tagline, color: colors.text, marginTop: space.md, marginBottom: -space.xs, maxWidth: 540 },
  sub: { ...type.body, lineHeight: 25, color: colors.textSoft, marginTop: space.md, marginBottom: space.xl, maxWidth: 540 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { paddingHorizontal: space.xl },
  stack: { flexDirection: 'row', marginBottom: space.sm },
  stackFace: { borderWidth: 2, borderColor: colors.navy },
  aside: { gap: space.xxs },
  asideRight: { alignItems: 'flex-end' },
  right: { textAlign: 'right' },
  asideTitle: { ...type.headline, color: colors.text },
  asideText: { ...type.subhead, lineHeight: 22, color: colors.textMuted },
  asideLink: { ...type.subhead, color: colors.gold, fontWeight: '600', marginTop: space.xs, paddingVertical: space.xs }
});
