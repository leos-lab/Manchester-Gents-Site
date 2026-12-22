import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { firstLine, replyingTo } from '../../lib/replies';
import { colors, radius, space, type } from '../../theme';
import { Icon } from '../Icon';
import { chatImageSource } from './ReplyQuote';

// Above the message box while replying or editing: "Replying to Sam" or
// "Editing message", the message's first line (or "Photo" with a
// thumbnail, or "Location"), and a button to cancel.
//   mode      { kind: 'reply' | 'edit', message }
//   myId      the member's id ("Replying to yourself")
//   onCancel  leaves the mode
export function ComposerStrip({ mode, myId, onCancel }) {
  if (!mode?.message) return null;
  const { kind, message } = mode;
  const editing = kind === 'edit';
  const photo = message.kind === 'IMAGE' || Boolean(message.imageUrl || message.localUri);
  const thumb = photo ? chatImageSource(message) : null;
  const title = editing ? 'Editing message' : replyingTo(message, myId);
  const line = firstLine(message);
  return (
    <View style={styles.strip}>
      {editing ? <Icon name="pencil" size={14} color={colors.gold} /> : <Icon name="arrowshape.turn.up.left" size={14} color={colors.gold} />}
      <View style={styles.words} accessible accessibilityLabel={line ? `${title}: ${line}` : title}>
        <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.6}>
          {title}
        </Text>
        {line ? (
          <Text style={styles.line} numberOfLines={1} maxFontSizeMultiplier={1.6}>
            {line}
          </Text>
        ) : null}
      </View>
      {thumb ? <Image source={thumb} style={styles.thumb} contentFit="cover" accessible={false} /> : null}
      <Pressable
        onPress={onCancel}
        hitSlop={8}
        style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={editing ? 'Cancel edit' : 'Cancel reply'}
      >
        <Icon name="xmark.circle.fill" size={22} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    paddingRight: space.xs,
    paddingTop: space.sm,
    paddingBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline
  },
  words: { flex: 1, gap: 1 },
  title: { ...type.footnote, color: colors.gold, fontWeight: '600' },
  line: { ...type.footnote, color: colors.textMuted },
  thumb: { width: 36, height: 36, borderRadius: radius.xs, borderCurve: 'continuous' },
  cancel: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 }
});
