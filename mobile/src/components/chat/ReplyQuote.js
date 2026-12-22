import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { privateImage } from '../../lib/api';
import { quoteContent, quoteLabel } from '../../lib/replies';
import { colors, radius, space, type } from '../../theme';
import { Icon } from '../Icon';

// A chat photo's picture by its message id. Chat photos are private
// ("pinstripe:<id>"), loaded through the website, which checks you're in
// the chat; `variant` is thumb, medium or display. A photo still sending
// shows the phone's own copy.
export function chatImageSource({ id, imageUrl, localUri }, variant = 'thumb') {
  if (localUri) return { uri: localUri };
  if (!imageUrl) return null;
  return imageUrl.startsWith('pinstripe:') ? privateImage(`/api/v1/chat/messages/${encodeURIComponent(id)}/image?v=${variant}`) : { uri: imageUrl };
}

// The quoted message inside a reply's bubble, above its words: a slightly
// darker strip with a bar down its side, the original sender's name and two
// lines (or "Photo" with a thumbnail, or "Location"). Tapping it shows the
// original. A deleted original says "Message deleted"; one from someone
// you've blocked says so, shows nothing of it and can't be opened.
//   replyTo      the server's summary { id, kind, sender, text, imageUrl, deleted, blocked }
//   mine         in your own (gold) bubble
//   onPress      opens the original
//   onLongPress  the bubble's own long press (the quote would swallow it)
export function ReplyQuote({ replyTo, mine, onPress, onLongPress }) {
  const content = quoteContent(replyTo);
  if (!content) return null;
  const tappable = content.tappable && Boolean(onPress);
  const thumb = content.photo ? chatImageSource({ id: replyTo.id, imageUrl: replyTo.imageUrl }) : null;
  return (
    <Pressable
      onPress={tappable ? onPress : () => Keyboard.dismiss()}
      onLongPress={onLongPress}
      delayLongPress={300}
      disabled={!tappable && !onLongPress}
      style={({ pressed }) => [styles.quote, mine ? styles.quoteMine : styles.quoteTheirs, pressed && tappable && styles.pressed]}
      accessibilityRole={tappable ? 'button' : 'text'}
      accessibilityLabel={quoteLabel(replyTo)}
      accessibilityHint={tappable ? 'Shows the original message' : undefined}
    >
      <View style={[styles.bar, mine ? styles.barMine : styles.barTheirs]} />
      <View style={styles.words}>
        {content.hidden ? (
          <Text style={[styles.text, mine && styles.textMine, styles.hidden]} numberOfLines={1}>
            {content.label}
          </Text>
        ) : (
          <>
            <Text style={[styles.name, mine && styles.nameMine]} numberOfLines={1}>
              {content.name}
            </Text>
            <View style={styles.line}>
              {content.location ? <Icon name="mappin.and.ellipse" size={13} color={mine ? colors.quoteMineText : colors.textMuted} /> : null}
              <Text style={[styles.text, mine && styles.textMine]} numberOfLines={2}>
                {content.text}
              </Text>
            </View>
          </>
        )}
      </View>
      {thumb ? <Image source={thumb} style={styles.thumb} contentFit="cover" accessible={false} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingRight: space.sm,
    paddingVertical: space.xs + 1,
    marginBottom: space.xs + 2,
    marginHorizontal: -space.xs
  },
  quoteMine: { backgroundColor: colors.quoteMine },
  quoteTheirs: { backgroundColor: colors.quoteTheirs },
  pressed: { opacity: 0.7 },
  bar: { alignSelf: 'stretch', width: 3, borderRadius: 2, marginLeft: space.xs, marginVertical: -space.xxs },
  barMine: { backgroundColor: colors.quoteMineBar },
  barTheirs: { backgroundColor: colors.gold },
  words: { flexShrink: 1, gap: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  name: { ...type.footnote, color: colors.gold, fontWeight: '600' },
  nameMine: { color: colors.bubbleMineText },
  text: { ...type.footnote, color: colors.textMuted, flexShrink: 1 },
  textMine: { color: colors.quoteMineText },
  hidden: { fontStyle: 'italic' },
  thumb: { width: 36, height: 36, borderRadius: radius.xs, borderCurve: 'continuous' }
});
