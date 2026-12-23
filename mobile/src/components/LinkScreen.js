import { useCallback, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../lib/content';
import { clubCoverFromHero } from '../lib/cover';
import { SheetScrollView } from './SheetScrollView';
import { ThemedText } from './ThemedText';
import { CoverImage, NightSentence } from './night';
import { colors, space, FORM_MAX_WIDTH, MAX_CONTENT_WIDTH } from '../theme';

// A screen a link in an email opens (app/verify-email.js, reset-password.js,
// unsubscribe.js), signed in or not. Laid out as "Check your email"
// (app/check-email.js).
export function LinkScreen({ sentence, title, children }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { content } = useContent();
  const side = { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right };
  return (
    <SheetScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={[styles.band, side, { paddingTop: insets.top + space.xxl, minHeight: Math.min(height * 0.42, 380) }]}>
        <CoverImage cover={clubCoverFromHero(content?.hero)} seed="sign-in" tone="band" tall={width < height} />
        <NightSentence size={width >= 600 ? 56 : 44}>{sentence}</NightSentence>
      </View>
      <View style={[styles.form, side, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.fields}>
          <ThemedText variant="title2" accessibilityRole="header">
            {title}
          </ThemedText>
          {children}
        </View>
      </View>
    </SheetScrollView>
  );
}

// The ways out of one. `wasIn`: everything was open to them when it opened, so
// `leave` goes back to where they were; anyone else goes to the app's start.
export function useLinkScreen() {
  const router = useRouter();
  const { signedIn, emailPending } = useAuth();
  const [wasIn] = useState(signedIn && !emailPending);

  const toStart = useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  }, [router]);
  const leave = useCallback(() => {
    if (wasIn && router.canGoBack()) router.back();
    else toStart();
  }, [wasIn, router, toStart]);
  const toSignIn = useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/welcome');
    router.push('/sign-in');
  }, [router]);
  return { wasIn, leave, toStart, toSignIn };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { flexGrow: 1 },
  band: { justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: space.lg },
  form: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingTop: space.lg },
  fields: { gap: space.md, width: '100%', maxWidth: FORM_MAX_WIDTH, alignSelf: 'center' }
});
