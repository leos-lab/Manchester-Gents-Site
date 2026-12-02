import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useContent } from '../src/lib/content';
import { clubCoverFromHero } from '../src/lib/cover';
import { hasSignedInBefore } from '../src/lib/session';
import { Button } from '../src/components/Button';
import { ThemedText } from '../src/components/ThemedText';
import { CoverImage, NightSentence, NightSub, sentenceSize } from '../src/components/night';
import { colors, radius, space, FORM_MAX_WIDTH, MAX_CONTENT_WIDTH } from '../src/theme';

// Signed out: the club's cover (the photo the website's home and sign-in
// pages use, toned navy and gold like every cover), the wordmark, one big
// sentence and the two ways in. As the website's sign-in page.
export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { content } = useContent();
  const cover = clubCoverFromHero(content?.hero);
  // "Good to see you." only for someone who has signed in here before.
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    hasSignedInBefore().then(setReturning);
  }, []);
  const size = Math.min(sentenceSize(width, height), 56);
  const side = { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll} bounces={false} contentInsetAdjustmentBehavior="never">
      {/* The cover fills the screen and grows with its words (large text). */}
      <View style={[styles.cover, { minHeight: height }]}>
        <CoverImage cover={cover} seed="welcome" tall={width < height} />
        <View style={[styles.top, side, { paddingTop: insets.top + space.lg }]}>
          <Image source={require('../assets/images/splash-icon.png')} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
          <ThemedText variant="displayS" tone="gold" style={styles.wordmark} accessibilityRole="header">
            Manchester Gents
          </ThemedText>
        </View>
        <View style={[styles.words, side, { paddingBottom: insets.bottom + space.xl }]}>
          <NightSentence size={size}>{returning ? 'Good to see you.' : 'Welcome to Manchester Gents.'}</NightSentence>
          {/* A dark band behind the line, so it reads over faces in the photo. */}
          <NightSub style={styles.subBand}>A quarterly suited social, with a chat for each night and the photos afterwards.</NightSub>
          <View style={styles.actions}>
            <Button title="Join the club" onPress={() => router.push('/register')} />
            <Button title="Sign in" variant="outline" onPress={() => router.push('/sign-in')} />
          </View>
          <View style={styles.links}>
            <ThemedText variant="subhead" tone="muted" style={styles.link} onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
              Community guidelines
            </ThemedText>
            <ThemedText variant="subhead" tone="muted" style={styles.link} onPress={() => router.push('/info/privacy')} accessibilityRole="link">
              Privacy policy
            </ThemedText>
          </View>
          {cover?.credit ? (
            <ThemedText variant="caption" tone="muted" numberOfLines={1}>
              {cover.credit}
            </ThemedText>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { flexGrow: 1 },
  cover: { justifyContent: 'space-between', overflow: 'hidden', backgroundColor: colors.navyDeep },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  logo: { width: 36, height: 36 },
  wordmark: { fontSize: 24, lineHeight: 26, paddingTop: space.xxs },
  subBand: {
    alignSelf: 'flex-start',
    backgroundColor: colors.scrim,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginLeft: -space.md
  },
  words: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: 0 },
  actions: { gap: space.md, maxWidth: FORM_MAX_WIDTH },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xl, marginTop: space.xl, marginBottom: space.sm },
  link: { textDecorationLine: 'underline' }
});
