import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../src/lib/api';
import { loadContent } from '../src/lib/content';
import { useAuth } from '../src/context/AuthContext';
import { useSheetPadding } from '../src/lib/layout';
import { addNightToCalendar } from '../src/lib/useNightActions';
import { notifyNightsChanged } from '../src/lib/nightEvents';
import { nightDateLabel } from '../src/lib/tonight';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { FullGuidelinesLink } from '../src/components/FullGuidelinesLink';
import { Icon } from '../src/components/Icon';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { formSheet } from '../src/navigation';
import { ThemedText } from '../src/components/ThemedText';
import { colors, radius, shadows, space } from '../src/theme';

// Saying you're coming, with the same words as the website: "Count me in"
// on the night opens this sheet, "Before you come" (what every member agrees
// to, the photography notice when it's switched on and hasn't been agreed,
// and an optional note), then "Count me in" again, then "You're going".
export default function CountMeIn() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const gutter = useSheetPadding(space.lg);
  const { user, updateUser } = useAuth();
  const [content, setContent] = useState(null);
  const [event, setEvent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [done, setDone] = useState(null); // 'CONFIRMED' | 'WAITLISTED'

  useEffect(() => {
    loadContent()
      .then(setContent)
      .catch(() => setContent({ guidelines: [], photographyNotice: { required: false } }));
    api
      .event(id)
      .then(({ event: e }) => setEvent(e))
      .catch(() => {});
  }, [id]);

  const notice = content?.photographyNotice;
  const agreedAt = user?.photoNoticeAgreedAt ? new Date(user.photoNoticeAgreedAt) : null;
  // Shown (and agreed to by confirming) when it's on and they haven't
  // accepted this version of it yet.
  const needsNotice = Boolean(notice?.required) && !(agreedAt && (!notice.updatedAt || agreedAt >= new Date(notice.updatedAt)));
  // Members who've already agreed to the community guidelines see one line
  // about them instead of the list.
  const termsAgreed = Boolean(user?.termsSignedAt) && user?.termsAgreed !== false;
  const guidelines = content?.guidelines || [];

  const countMeIn = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Counting in agrees to what this sheet showed: the guidelines (the
      // server refuses an RSVP without them) and the photography notice.
      const agreeing = { ...(termsAgreed ? {} : { acceptTerms: true }), ...(needsNotice ? { photoNoticeAgreed: true } : {}) };
      if (Object.keys(agreeing).length) {
        const { me } = await api.updateMe(agreeing);
        await updateUser(me);
      }
      const reply = await api.rsvp(id, note.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDone(reply?.rsvp?.status === 'WAITLISTED' ? 'WAITLISTED' : 'CONFIRMED');
      // Home, What's on and the night's page update now, not on a pull.
      notifyNightsChanged(id);
    } catch (e) {
      // Already going (counted in elsewhere since this page loaded): that's
      // the outcome he wanted, so it's shown as success, not an error (F2).
      if (/already (going|booked)/i.test(e.message || '')) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setDone('CONFIRMED');
        notifyNightsChanged(id);
        return;
      }
      Alert.alert('Couldn’t save your place', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const going = done === 'CONFIRMED';
    return (
      <SheetScrollView style={formSheet} contentContainerStyle={[styles.content, gutter]} contentInsetAdjustmentBehavior="never">
        {/* The big sentence says it; the header doesn't repeat it (L9). Nor
            is there anything to cancel now: options left out keep their last
            value, so Android's Cancel is cleared, and no arrow takes its place. */}
        <Stack.Screen options={{ title: '', headerLeft: undefined, headerBackVisible: false }} />
        <View style={styles.done}>
          <Icon name={going ? 'checkmark.seal.fill' : 'clock'} size={44} color={colors.gold} />
          <ThemedText variant="displayM" tone="gold" style={styles.center}>
            {going ? 'You’re going.' : 'You’re on the waiting list.'}
          </ThemedText>
          <ThemedText variant="callout" tone="muted" style={styles.center}>
            {going
              ? `See you ${event ? `on ${nightDateLabel(event)}` : 'there'}. You’re in the night’s chat too, with everyone else who’s going.`
              : 'If a place comes up, the team will move you onto the guest list and let you know.'}
          </ThemedText>
        </View>
        {going && event ? <Button title="Add to calendar" variant="outline" onPress={() => addNightToCalendar(event)} /> : null}
        <Button title="Done" onPress={() => router.back()} />
      </SheetScrollView>
    );
  }

  return (
    <SheetScrollView
      style={formSheet}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Stack.Screen options={{ title: 'Before you come' }} />
      <SheetCancel />
      {/* One link to the community guidelines on this sheet (N6). */}
      {termsAgreed ? (
        <ThemedText variant="callout" tone="muted">
          You’ve agreed to the community guidelines.{' '}
          <ThemedText variant="callout" tone="gold" weight="600" onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
            Read them again
          </ThemedText>
        </ThemedText>
      ) : (
        <>
          <ThemedText variant="callout" tone="muted">
            {user?.termsSignedAt ? 'We’ve updated our community guidelines. Saying you’re coming means you agree to them.' : 'What every gent agrees to. Saying you’re coming means you agree to them for this night.'}
          </ThemedText>
          {guidelines.map((g) => (
            <View key={g.key} style={styles.item}>
              <Icon name="checkmark.seal.fill" size={18} color={colors.gold} style={styles.icon} />
              <View style={styles.itemText}>
                <ThemedText variant="callout" weight="600">
                  {g.title}
                </ThemedText>
                <ThemedText variant="subhead" tone="muted">
                  {g.description}
                </ThemedText>
              </View>
            </View>
          ))}
          <FullGuidelinesLink style={styles.link} />
        </>
      )}
      {needsNotice ? (
        <View style={styles.notice}>
          <ThemedText variant="callout" weight="600">
            {notice.title}
          </ThemedText>
          {(notice.paragraphs || []).map((p, i) => (
            <ThemedText key={i} variant="subhead" tone="muted">
              {p}
            </ThemedText>
          ))}
        </View>
      ) : null}
      <Field
        label="Anything we should know?"
        hint="For example, you need step-free access, or it’s your first night. Please don’t share medical details."
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={500}
      />
      {/* Cancel (top left) is the way out; no second "Not now" (N11). */}
      <Button title="Count me in" onPress={countMeIn} loading={busy} disabled={!content} />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space.lg, paddingBottom: space.xxl, gap: space.md },
  item: { flexDirection: 'row', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.md },
  icon: { marginTop: space.xxs },
  itemText: { flex: 1, gap: space.xs },
  notice: { gap: space.sm, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.md, boxShadow: shadows.goldEdge },
  link: { alignSelf: 'center' },
  done: { alignItems: 'center', gap: space.md, paddingVertical: space.xl },
  center: { textAlign: 'center' }
});
