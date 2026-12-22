import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/lib/api';
import { useContent } from '../src/lib/content';
import { clubCoverFromHero } from '../src/lib/cover';
import { Button } from '../src/components/Button';
import { ChangeEmailForm } from '../src/components/ChangeEmailForm';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { ThemedText } from '../src/components/ThemedText';
import { CoverImage, NightSentence, NightSub } from '../src/components/night';
import { colors, space, FORM_MAX_WIDTH, MAX_CONTENT_WIDTH } from '../src/theme';

// The email check at sign-up, laid out as Sign in: what a signed-in member
// sees until they open the link we emailed them. It looks again when it opens
// and whenever the app comes back to the front (the link's page offers "Open
// the app"); once the address is confirmed, the guards in app/_layout.js move
// on to Home. If no link has gone to their address yet (a member from before
// the check), it sends one as it opens.
export default function CheckEmail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { content } = useContent();
  const { user, refreshMe, signOut } = useAuth();
  const [changing, setChanging] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null); // { text, error }
  // Missing from an older server: it doesn't say when one couldn't be sent.
  const linkSent = user?.emailLinkSent !== false;
  const [autoSending, setAutoSending] = useState(!linkSent);
  const asked = useRef(false);
  const side = { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right };

  // Offline, it just stays here until the next look.
  const look = useCallback(() => refreshMe().catch(() => {}), [refreshMe]);
  useEffect(() => {
    look();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && look());
    return () => sub.remove();
  }, [look]);

  // Once each time this opens; "Send it again" is there after that. The look
  // afterwards says how it went (emailLinkSent).
  useEffect(() => {
    if (linkSent || asked.current) return;
    asked.current = true;
    setAutoSending(true);
    api
      .resendConfirmation()
      .catch(() => {})
      .then(look)
      .finally(() => setAutoSending(false));
  }, [linkSent, look]);

  const resend = async () => {
    setSending(true);
    setMessage(null);
    try {
      const reply = await api.resendConfirmation();
      if (reply.emailVerified) await look();
      else {
        setMessage({ text: `We’ve sent a new link to ${reply.email}. Any earlier link has stopped working.` });
        if (!linkSent) await look();
      }
    } catch (e) {
      setMessage({ text: e.message, error: true });
    } finally {
      setSending(false);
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
      <View style={[styles.band, side, { paddingTop: insets.top + space.xxl, minHeight: Math.min(height * 0.42, 380) }]}>
        <CoverImage cover={clubCoverFromHero(content?.hero)} seed="sign-in" tone="band" tall={width < height} />
        <NightSentence size={width >= 600 ? 56 : 44}>Nearly there.</NightSentence>
        <NightSub style={styles.sub}>Confirm your email address, then come and say hello.</NightSub>
      </View>

      <View style={[styles.form, side, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.fields}>
          <ThemedText variant="title2" accessibilityRole="header">
            Check your email
          </ThemedText>
          {user?.existingMember ? (
            <ThemedText variant="callout">
              You’re still a member, and everything’s waiting for you. We ask every member to confirm their email address.
            </ThemedText>
          ) : null}
          <ThemedText variant="callout" accessibilityLiveRegion="polite">
            {linkSent ? 'We’ve sent a link to ' : autoSending ? 'Sending a link to ' : 'We couldn’t send the link to '}
            <ThemedText variant="callout" weight="600" selectable>
              {user?.email || 'your email address'}
            </ThemedText>
            {linkSent
              ? '. Open it to confirm the address is yours, and you’re in.'
              : autoSending
                ? '…'
                : '. Choose “Send it again” in a minute, then open the link to confirm the address is yours.'}
          </ThemedText>
          {linkSent ? (
            <ThemedText variant="subhead" tone="muted">
              Nothing there after a few minutes? Look in junk, or send it again.
              {user?.existingMember ? ' If you don’t use that address any more, change it below.' : ''}
            </ThemedText>
          ) : null}
          {message ? (
            <ThemedText variant="subhead" tone={message.error ? 'danger' : 'gold'} accessibilityLiveRegion="polite" selectable>
              {message.text}
            </ThemedText>
          ) : null}
          {changing ? (
            <View style={styles.change}>
              <ChangeEmailForm
                onDone={(email, sent) => {
                  setChanging(false);
                  // If it wasn't sent, the words above say so.
                  setMessage(sent ? { text: `We’ve sent a link to ${email}.` } : null);
                }}
                onCancel={() => setChanging(false)}
              />
            </View>
          ) : (
            <>
              <Button title="Send it again" onPress={resend} loading={sending} />
              <Button
                title="Change email address"
                variant="secondary"
                onPress={() => {
                  setMessage(null);
                  setChanging(true);
                }}
              />
              <Button title="Sign out" variant="ghost" onPress={signOut} />
              <ThemedText
                variant="subhead"
                tone="muted"
                style={styles.footer}
                onPress={() => router.push('/delete-account')}
                accessibilityRole="link"
              >
                Delete your account
              </ThemedText>
            </>
          )}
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
  change: { marginTop: space.sm },
  footer: { textAlign: 'center', paddingVertical: space.md }
});
