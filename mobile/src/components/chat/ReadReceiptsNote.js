import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { Alert } from '../../lib/alert';
import { api } from '../../lib/api';
import { noteUpdate } from '../../lib/receipts';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../context/ChatContext';
import { fitSheet } from '../../navigation';
import { useSheetPadding } from '../../lib/layout';
import { Button } from '../Button';
import { NativeSwitch } from '../NativeSwitch';
import { ThemedText } from '../ThemedText';
import { space } from '../../theme';

// The one-time note about read receipts (the spec's "a one-time note with a
// switch"): shown once per member, the first time they open the Chats tab
// after the launch, wherever they see it first (the website has its own).
//
// <ReadReceiptsNote /> sits in the Chats tab and in a chat (one opened
// straight from a notification shows it there) and opens the sheet
// (app/read-receipts-note.js, <ReadReceiptsNoteSheet />) when:
//   - the chat server's `ready` has come, and says `readReceiptsNoteSeen`
//     is false (a server that doesn't send it shows nothing);
//   - its screen is in front, with nothing presented over it (What's new
//     on first launch, another sheet), for a moment: anything opened over it
//     in that moment cancels it, and it waits until the tab is back in front;
//   - it hasn't been opened yet in this session for this member.
// Done saves the switch and marks the note seen. If that fails, the note is
// closed for this session and comes back next launch.

// Members it has opened for since the app started.
const opened = new Set();
// How long the tab must stay in front first: longer while What's new may
// still be on its way (it opens a moment after sign-in, for members who
// haven't chosen a photo yet; app/_layout.js).
const SETTLE_MS = 800;
const SETTLE_FIRST_LAUNCH_MS = 2500;

// Is the note still to open for this member? A chat doesn't mark itself
// read until it has (src/lib/chatPresence.js): the member reads the note,
// and can turn receipts off, before anyone sees a read of theirs.
export function noteDue(chatUser) {
  return Boolean(chatUser?.id) && chatUser.readReceiptsNoteSeen === false && !opened.has(chatUser.id);
}

export function ReadReceiptsNote() {
  const router = useRouter();
  const focused = useIsFocused();
  const { user: chatUser } = useChat();
  const { user } = useAuth();
  const id = chatUser?.id;
  const due = noteDue(chatUser);
  const settle = user?.avatarPromptDoneAt ? SETTLE_MS : SETTLE_FIRST_LAUNCH_MS;
  useEffect(() => {
    if (!due || !focused) return undefined;
    const timer = setTimeout(() => {
      if (opened.has(id)) return;
      opened.add(id);
      router.push('/read-receipts-note');
    }, settle);
    return () => clearTimeout(timer);
  }, [due, focused, id, settle, router]);
  return null;
}

// The sheet: the sentence, a Read receipts switch (the current setting, on
// by default) and Done. Dragged down, it counts as Done.
// Until the member touches it, the switch follows the setting (another
// device may change it while this is open), and Done only marks the note
// seen: read receipts are sent only when the member changed them here
// (noteUpdate in src/lib/receipts.js).
export function ReadReceiptsNoteSheet() {
  const router = useRouter();
  const padding = useSheetPadding(space.xl);
  const { updateUser: updateAuthUser } = useAuth();
  const { user: chatUser, updateUser: updateChatUser } = useChat();
  const current = chatUser?.readReceipts !== false;
  const [on, setOn] = useState(current);
  const [busy, setBusy] = useState(false);
  const touched = useRef(false);
  const onRef = useRef(on);
  onRef.current = on;
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    if (!touched.current) setOn(current);
  }, [current]);
  const change = (value) => {
    touched.current = true;
    setOn(value);
  };
  const saved = useRef(false); // Done pressed (or the sheet dragged away)
  const mounted = useRef(true);

  const save = async () => {
    if (saved.current) return;
    saved.current = true;
    const update = noteUpdate({ touched: touched.current, chosen: onRef.current, current: currentRef.current });
    try {
      const { me } = await api.updateMe(update);
      if (me) await updateAuthUser(me);
      updateChatUser({
        ...(typeof me?.readReceipts === 'boolean'
          ? { readReceipts: me.readReceipts }
          : 'readReceipts' in update
            ? { readReceipts: update.readReceipts }
            : null),
        readReceiptsNoteSeen: true
      });
    } catch {
      // Closed for now; it comes back next launch. Turning them off didn't
      // happen, so say so (anything else changed nothing).
      if (update.readReceipts === false) {
        Alert.alert('Couldn’t turn read receipts off', 'They’re still on. You can turn them off in Profile, or we’ll ask again next time you open the app.');
      }
    }
  };

  const done = async () => {
    if (saved.current) return;
    setBusy(true);
    await save();
    if (mounted.current) router.back();
  };

  // Dragged down without Done: the same as Done.
  useEffect(
    () => () => {
      mounted.current = false;
      save();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  return (
    <ScrollView style={fitSheet} contentContainerStyle={[styles.content, padding]} contentInsetAdjustmentBehavior="never">
      <ThemedText variant="title2" accessibilityRole="header">
        People can now see when you’ve read their messages
      </ThemedText>
      <View style={styles.setting}>
        <NativeSwitch label="Read receipts" value={on} onValueChange={change} disabled={busy} />
        <ThemedText variant="footnote" tone="muted">
          Turn off to stop sharing when you’ve read messages. You won’t see others’ either. You can change this later in Profile.
        </ThemedText>
      </View>
      <Button title="Done" onPress={done} loading={busy} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space.xl, gap: space.xl },
  setting: { gap: space.xs + space.xxs }
});
