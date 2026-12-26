import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, space } from '../theme';
import { ThemedText } from './ThemedText';

// The community guidelines' short version, with the full ones a tap away: at the
// end of it members agree to both (app/info/[page].js, and joining in
// app/register.js, which each have the button).
//   short   src/lib/shortGuidelines.js
//   asks    there's an "I agree" under it, so it says what that means
export function ShortGuidelines({ short, asks = false }) {
  const router = useRouter();
  return (
    <View>
      <ThemedText variant="callout" tone="muted">
        {short.intro}
      </ThemedText>
      <View style={styles.points}>
        {short.points.map(({ title, text }, n) => (
          // One thing to a screen reader, with the pause the line break is.
          <View key={title} style={[styles.point, n > 0 && styles.rule]} accessible accessibilityLabel={`${title}. ${text}`}>
            <ThemedText variant="callout" weight="600">
              {title}
            </ThemedText>
            <ThemedText variant="subhead" tone="muted">
              {text}
            </ThemedText>
          </View>
        ))}
      </View>
      <View style={[styles.foot, styles.rule]}>
        {asks ? <ThemedText variant="subhead">{short.note}</ThemedText> : null}
        <Pressable onPress={() => router.push('/info/guidelines')} accessibilityRole="link" style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
          <ThemedText variant="callout" tone="gold" weight="600">
            Read the full guidelines
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  points: { marginTop: space.xs },
  point: { paddingVertical: space.md, gap: space.xxs },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  foot: { paddingTop: space.md, gap: space.xs },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 }
});
