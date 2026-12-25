import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../src/lib/api';
import { useChat } from '../src/context/ChatContext';
import { hidePhoto } from '../src/lib/hiddenPhotos';
import { useSheetPadding } from '../src/lib/layout';
import { HIDDEN_NOW, PHOTO_HIDDEN_NOTE, UNDER_18, UNDER_18_NOTE, hidingNote, reasonsFor, reportReason } from '../src/lib/report';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { Icon } from '../src/components/Icon';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { formSheet } from '../src/navigation';
import { ThemedText } from '../src/components/ThemedText';
import { colors, radius, space } from '../src/theme';
import { plainError } from '../src/lib/plainError';

const WHAT = {
  member: 'this member',
  photo: 'this photo',
  room: 'this group',
  message: 'this message'
};

// Reporting something to the team: why (one of the listed reasons), an optional
// note, then send. Opened with ?kind=member|photo|room|message&targetId=…
// (&eventId= for a photo, &name= to say who or what, &hides=1 for a chat
// photo, which goes as soon as it's reported, &picture= for the profile photo
// or group picture they were looking at, which goes for some reasons). Members, photos and
// groups go to POST /api/v1/reports; messages through the chat server, as
// they always have.
export default function Report() {
  const { kind = 'member', targetId, eventId, name, what: whatParam, hides, picture } = useLocalSearchParams();
  // A night's chat is "this chat", not "this group" (N7).
  const what = whatParam || WHAT[kind];
  const router = useRouter();
  const { client } = useChat();
  const gutter = useSheetPadding(space.lg);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const thanks = (title = 'Thanks. The team will look at it.') => {
    Alert.alert(title, 'Reports are private: nobody else is told who sent one.', [{ text: 'OK', onPress: () => router.back() }]);
  };

  const send = async () => {
    if (!reason || !targetId) return;
    setBusy(true);
    const text = reportReason(reason, note);
    let gone = false; // the picture it's about
    try {
      if (kind === 'message') {
        if (!client) throw Object.assign(new Error('Not connected.'), { code: 'disconnected' });
        await client.request('report', { messageId: targetId, reason: text });
      } else {
        const { hidden } = await api.report({ kind, targetId, eventId, picture, reason: text });
        if (hidden && kind === 'photo') hidePhoto(targetId);
        // What the chat server says too, but only for a chat that's open.
        if (hidden && kind === 'room') client?.emit('room_updated', { roomId: targetId, photoUrl: null });
        gone = hidden;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      thanks(gone ? HIDDEN_NOW : undefined);
    } catch (e) {
      if (e.status === 409) thanks('You’ve already reported this. The team will look at it.');
      else Alert.alert('Couldn’t send the report', plainError(e));
    } finally {
      setBusy(false);
    }
  };

  // About the reason they've chosen.
  const said = [kind === 'photo' ? null : hidingNote(kind, reason, picture), reason === UNDER_18 && UNDER_18_NOTE].filter(Boolean).join(' ');

  const title = `Report ${name || what || 'this'}`;

  return (
    <SheetScrollView
      style={formSheet}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Stack.Screen options={{ title }} />
      <SheetCancel />
      <ThemedText variant="callout" tone="muted">
        What’s wrong with {what || 'it'}? We aim to look at every report within 24 hours, and always within 48.{hides || kind === 'photo' ? ` ${PHOTO_HIDDEN_NOTE}` : ''}
      </ThemedText>
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {reasonsFor(kind).map((r) => {
          const on = reason === r;
          return (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              style={({ pressed }) => [styles.reason, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <ThemedText variant="body" style={styles.flex}>
                {r}
              </ThemedText>
              <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={22} color={on ? colors.gold : colors.textFaint} />
            </Pressable>
          );
        })}
      </View>
      {said ? (
        <ThemedText variant="callout" accessibilityLiveRegion="polite">
          {said}
        </ThemedText>
      ) : null}
      <Field label="Anything to add?" hint="Optional." value={note} onChangeText={setNote} multiline maxLength={500} />
      <Button title="Send report" onPress={send} loading={busy} disabled={!reason || !targetId} />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space.lg, paddingBottom: space.xxl, gap: space.lg },
  flex: { flex: 1 },
  reasons: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 50,
    paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairlineFaint
  },
  pressed: { backgroundColor: colors.cardPressed }
});
