import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/lib/api';
import { useContent } from '../src/lib/content';
import { clubCoverFromHero } from '../src/lib/cover';
import { afterConfirming, confirmProblem } from '../src/lib/emailCheck';
import { Button } from '../src/components/Button';
import { ThemedText } from '../src/components/ThemedText';
import { CoverImage, NightSentence } from '../src/components/night';
import { colors, space, FORM_MAX_WIDTH, MAX_CONTENT_WIDTH } from '../src/theme';

// Where the "Confirm your email" link opens when the app is on the phone (the
// website's lib/appLinks.js). It confirms the address as the website's page
// does, then carries on into the app. It never signs anyone in: whoever isn't
// is offered Sign in. Laid out as "Check your email" (app/check-email.js).
export default function VerifyEmail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { content } = useContent();
  const { token } = useLocalSearchParams();
  const { signedIn, emailPending, refreshMe } = useAuth();
  // Everything was open to them already: they go back to where they were.
  const [wasIn] = useState(signedIn && !emailPending);
  const [view, setView] = useState('checking'); // 'checking' | 'confirmed' | 'problem'
  const [problem, setProblem] = useState(null); // { text, retry }
  const [attempt, setAttempt] = useState(0);
  const side = { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right };

  const carryOn = useCallback(() => {
    if (wasIn && router.canGoBack()) {
      router.back();
      return;
    }
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
  }, [wasIn, router]);

  useEffect(() => {
    if (!token) {
      carryOn();
      return undefined;
    }
    let gone = false;
    api
      .verifyEmail(String(token))
      .then(async () => {
        // Signed in: on to Home (and the story), or back to "Check your email"
        // if the link was for somebody else's address.
        const next = await afterConfirming({ signedIn, refreshMe });
        if (gone) return;
        if (next === 'in') carryOn();
        else setView('confirmed');
      })
      .catch((error) => {
        if (gone) return;
        setProblem(confirmProblem(error));
        setView('problem');
      });
    return () => {
      gone = true;
    };
  }, [token, attempt, signedIn, refreshMe, carryOn]);

  const toSignIn = () => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/welcome');
    router.push('/sign-in');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll} contentInsetAdjustmentBehavior="never">
      <View style={[styles.band, side, { paddingTop: insets.top + space.xxl, minHeight: Math.min(height * 0.42, 380) }]}>
        <CoverImage cover={clubCoverFromHero(content?.hero)} seed="sign-in" tone="band" tall={width < height} />
        <NightSentence size={width >= 600 ? 56 : 44}>{view === 'confirmed' ? 'You’re all set.' : 'Nearly there.'}</NightSentence>
      </View>
      <View style={[styles.form, side, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.fields}>
          <ThemedText variant="title2" accessibilityRole="header">
            {view === 'checking' ? 'Confirming your email' : view === 'confirmed' ? 'Email confirmed' : 'That link didn’t work'}
          </ThemedText>
          <ThemedText variant="callout" accessibilityLiveRegion="polite">
            {view === 'checking'
              ? 'One moment…'
              : view === 'confirmed'
                ? signedIn
                  ? 'Thanks. Everything’s ready for you.'
                  : 'Thanks. Sign in and everything’s ready for you.'
                : problem.text}
          </ThemedText>
          {view === 'confirmed' ? <Button title={signedIn ? 'Carry on' : 'Sign in'} onPress={signedIn ? carryOn : toSignIn} /> : null}
          {view === 'problem' && problem.retry ? (
            <Button
              title="Try again"
              onPress={() => {
                setView('checking');
                setAttempt((n) => n + 1);
              }}
            />
          ) : null}
          {view === 'problem' && !problem.retry ? (
            <Button
              title={wasIn ? 'Carry on' : signedIn ? 'Get a new link' : 'Sign in to get a new link'}
              onPress={signedIn ? carryOn : toSignIn}
            />
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { flexGrow: 1 },
  band: { justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: space.lg },
  form: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingTop: space.lg },
  fields: { gap: space.md, width: '100%', maxWidth: FORM_MAX_WIDTH, alignSelf: 'center' }
});
