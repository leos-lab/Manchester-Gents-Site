import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { useSheetPadding } from '../src/lib/layout';
import { answerUploader, uploadRequest } from '../src/lib/uploadCredit';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { ThemedText } from '../src/components/ThemedText';
import { uploaderLabel } from '../src/components/UploaderPrompt';
import { colors, space } from '../src/theme';

// Who took the photos being added to a night's gallery (a form sheet, so it
// gets the system's grabber, detents and swipe to close). The gallery waits
// for the answer (src/lib/uploadCredit.js); closing the sheet any way at all
// cancels.
export default function UploadCredit() {
  const router = useRouter();
  const gutter = useSheetPadding(space.lg);
  const { user } = useAuth();
  const [request] = useState(uploadRequest);
  const [someoneElse, setSomeoneElse] = useState(false);
  const [name, setName] = useState('');
  const answered = useRef(false);
  const mine = uploaderLabel(user);
  const count = request?.count || 0;
  const photos = `${count} ${count === 1 ? 'photo' : 'photos'}`;
  const one = count === 1; // "Add it as Alfie", "Who took it?" (L11)

  // Swiped away or cancelled: the gallery gets "no".
  useEffect(() => () => !answered.current && answerUploader(null), []);

  const upload = (credit) => {
    answered.current = true;
    answerUploader(credit);
    router.back();
  };

  return (
    <SheetScrollView style={styles.screen} contentContainerStyle={[styles.content, gutter]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <SheetCancel />
      <ThemedText variant="title2">Add {photos}</ThemedText>
      {someoneElse ? (
        <>
          <ThemedText variant="subhead" tone="muted">
            {one ? 'Who took it? Their name is shown with the photo.' : 'Who took them? Their name is shown with the photos.'}
          </ThemedText>
          <Field
            label="Photos by"
            value={name}
            onChangeText={setName}
            placeholder="For example, Sam (@samjones)"
            autoFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => name.trim() && upload(name.trim())}
          />
          <Button title={one ? 'Add the photo' : 'Add the photos'} onPress={() => upload(name.trim())} disabled={!name.trim()} />
          <Button title={`Add ${one ? 'it' : 'them'} as ${mine} instead`} variant="ghost" onPress={() => setSomeoneElse(false)} />
        </>
      ) : (
        <>
          <ThemedText variant="subhead" tone="muted">
            Photos are shown with who added them.
          </ThemedText>
          <Button title={`Add ${one ? 'it' : 'them'} as ${mine}`} onPress={() => upload(mine)} />
          <Button title="Adding them for someone else?" variant="secondary" onPress={() => setSomeoneElse(true)} />
        </>
      )}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingTop: space.lg, gap: space.md }
});
