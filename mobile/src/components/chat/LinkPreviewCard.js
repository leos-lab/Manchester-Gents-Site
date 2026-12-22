import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { API_URL } from '../../config';
import { cardLabel, imageSource, siteLabel } from '../../lib/linkRoutes';
import { colors, radius, space, type } from '../../theme';

// The card under a message with a link: the picture (16:9, in the muted
// card colour while it loads, gone if it can't load), the site's name, the
// title and up to two lines of description. It sits in the bubble in the
// bubble's own tones (darker on yours, lighter on theirs) and stretches to
// the bubble's width. A tap opens the link (the caller decides where); a long
// press goes to the bubble's own menu, so the card never swallows it.
//   preview      the message's preview { url, kind, title, description, siteName, imagePath }
//   mine         in your own (gold) bubble
//   onPress      open the link
//   onLongPress  the bubble's long press (undefined where the iOS menu has it)
export function LinkPreviewCard({ preview, mine, onPress, onLongPress }) {
  const source = imageSource(preview?.imagePath, API_URL);
  // Which picture failed to load: a new picture (the preview changed) tries again.
  const [failedPath, setFailedPath] = useState(null);
  const failed = failedPath !== null && failedPath === preview?.imagePath;
  if (!preview?.title) return null;
  const showImage = Boolean(source) && !failed;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      style={({ pressed }) => [styles.card, mine ? styles.cardMine : styles.cardTheirs, pressed && styles.pressed]}
      accessibilityRole="link"
      accessibilityLabel={cardLabel(preview)}
    >
      {showImage ? (
        <View style={styles.imageWrap}>
          <Image source={source} style={styles.image} contentFit="cover" transition={150} onError={() => setFailedPath(preview.imagePath)} accessible={false} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text style={[styles.site, mine && styles.siteMine]} numberOfLines={1}>
          {siteLabel(preview)}
        </Text>
        <Text style={[styles.title, mine && styles.titleMine]} numberOfLines={2}>
          {preview.title}
        </Text>
        {preview.description ? (
          <Text style={[styles.description, mine && styles.descriptionMine]} numberOfLines={2}>
            {preview.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', minWidth: 200, overflow: 'hidden', borderRadius: radius.md, borderCurve: 'continuous', marginTop: space.xs },
  cardMine: { backgroundColor: colors.quoteMine },
  cardTheirs: { backgroundColor: colors.quoteTheirs },
  pressed: { opacity: 0.8 },
  // The muted card colour shows while the picture loads.
  imageWrap: { width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.placeholder },
  image: { width: '100%', height: '100%' },
  text: { paddingHorizontal: space.sm, paddingVertical: space.sm, gap: 2 },
  site: { ...type.footnote, color: colors.textMuted },
  siteMine: { color: colors.quoteMineText },
  title: { ...type.callout, fontWeight: '600', color: colors.text },
  titleMine: { color: colors.bubbleMineText },
  description: { ...type.footnote, color: colors.textSoft },
  descriptionMine: { color: colors.quoteMineText }
});
