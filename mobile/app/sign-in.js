import { useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/context/AuthContext';
import { useContent } from '../src/lib/content';
import { clubCoverFromHero } from '../src/lib/cover';
import { isBlocked } from '../src/lib/story';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { HeaderBack } from '../src/components/HeaderBack';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { ThemedText } from '../src/components/ThemedText';
import { CoverImage, NightSentence, NightSub } from '../src/components/night';
import { colors, space, FORM_MAX_WIDTH, MAX_CONTENT_WIDTH } from '../src/theme';

// Signing in, as on the website: the club's cover with "Good to see you
// again.", then the form with labels that stay visible while typing. The
// scroll view makes room for the keyboard itself (a keyboard-avoiding view
// moved the fields under the finger as the keyboard opened).
export default function SignIn() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { width, height } = useWindowDimensions();
  const { content } = useContent();
  const { signIn } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const passwordRef = useRef(null);
  const side = { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right };

  const submit = async () => {
    if (busy) return;
    if (!identifier.trim() || !password) {
      setError('Enter your email or Instagram username, and your password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(identifier, password);
    } catch (e) {
      if (isBlocked(e)) router.push('/adults-only');
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <HeaderBack />
      <View style={[styles.band, side, { paddingTop: headerHeight + space.xxl, minHeight: Math.min(height * 0.42, 380) }]}>
        <CoverImage cover={clubCoverFromHero(content?.hero)} seed="sign-in" tone="band" tall={width < height} />
        <NightSentence size={width >= 600 ? 56 : 44}>Good to see you again.</NightSentence>
        <NightSub style={styles.sub}>Sign in to see what’s on and say hello in the chat.</NightSub>
      </View>

      <View style={[styles.form, side, { paddingBottom: insets.bottom + space.xxl }]}>
        {/* As wide as the welcome screen's buttons, at most (FORM_MAX_WIDTH),
            centred like Join's column (L2). */}
        <View style={styles.fields}>
          <Field
            label="Email or Instagram username"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            keyboardType="email-address"
            // Uncontrolled: the field keeps its own text, so fast typing can't
            // race a re-render of this screen and lose the last characters (N8).
            defaultValue=""
            onChangeText={(value) => {
              setIdentifier(value);
              if (error) setError(null);
            }}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Field
            ref={passwordRef}
            label="Password"
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            defaultValue=""
            onChangeText={(value) => {
              setPassword(value);
              if (error) setError(null);
            }}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {error ? (
            <ThemedText variant="subhead" tone="danger" accessibilityLiveRegion="polite" selectable>
              {error}
            </ThemedText>
          ) : null}
          <Button title="Sign in" onPress={submit} loading={busy} />
          <Button
            title="Forgot your password?"
            variant="ghost"
            onPress={() => router.push({ pathname: '/forgot-password', params: identifier.trim() ? { identifier: identifier.trim() } : {} })}
          />
          <ThemedText variant="subhead" tone="muted" style={styles.footer}>
            New here?{' '}
            <ThemedText variant="subhead" tone="gold" weight="600" onPress={() => router.replace('/register')} accessibilityRole="link">
              Join the club
            </ThemedText>
          </ThemedText>
        </View>
      </View>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { flexGrow: 1 },
  band: { justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: space.lg },
  sub: { marginBottom: 0 },
  form: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingTop: space.lg },
  fields: { gap: space.md, width: '100%', maxWidth: FORM_MAX_WIDTH, alignSelf: 'center' },
  footer: { textAlign: 'center', marginTop: space.lg }
});
