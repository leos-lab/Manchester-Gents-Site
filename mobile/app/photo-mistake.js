import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert } from '../src/lib/alert';
import { api } from '../src/lib/api';
import { closeSheet } from '../src/lib/closeSheet';
import { useSheetPadding } from '../src/lib/layout';
import { plainError } from '../src/lib/plainError';
import { MISTAKE, whyNotBack } from '../src/lib/report';
import { useLoader } from '../src/lib/useLoader';
import { Button } from '../src/components/Button';
import { Field } from '../src/components/Form';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { ThemedText } from '../src/components/ThemedText';
import { colors, radius, space } from '../src/theme';

// "Put this photo back?" for a photo that was locked by mistake (?id=, from
// src/components/admin/LockedPhoto.js). Someone has to have told the club, and
// what they said is kept. The server says who that may be and what would happen
// (`mistake`), and checks it all again. The photo is never shown here.
export default function PhotoMistake() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const navigation = useNavigation();
  const gutter = useSheetPadding(space.lgx);
  const { top } = useSafeAreaInsets();
  const { data, error, reload } = useLoader(() => api.admin.reports());
  const [because, setBecause] = useState(null);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  // The reply, or OK on the message, can come after the sheet has gone.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const close = () => closeSheet({ mounted: mounted.current, isFocused: () => navigation.isFocused(), back: () => router.back() });
  // What happened, or why it can't be: there's nothing more to do here.
  const over = (said) => Alert.alert(said, undefined, [{ text: 'OK', onPress: close }]);

  const photo = data?.locked?.find((each) => each.id === id);
  const mistake = photo?.mistake;

  const putBack = async () => {
    setBusy(true);
    try {
      const { said } = await api.admin.photoMistake(id, { because, told: told.trim(), seen: mistake.seen });
      over(said);
    } catch (e) {
      if ([404, 409].includes(e.status)) over(e.message);
      else {
        Alert.alert('Couldn’t put it back', plainError(e));
        await reload();
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <SheetScrollView
      // Android's is the whole screen: nothing scrolls under the clock.
      style={[styles.sheet, process.env.EXPO_OS === 'android' && { marginTop: top }]}
      contentContainerStyle={[styles.content, gutter, process.env.EXPO_OS === 'android' && styles.android]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <ThemedText variant="title2" accessibilityRole="header">
        {MISTAKE.ask}
      </ThemedText>
      {mistake?.can ? (
        <>
          <ThemedText tone="muted">{MISTAKE.only}</ThemedText>
          <View style={styles.question}>
            <ThemedText variant="subhead" tone="muted" weight="600">
              {MISTAKE.how}
            </ThemedText>
            <View style={styles.answers} accessibilityRole="radiogroup" accessibilityLabel={MISTAKE.how}>
              {mistake.answers.map(({ key, label, hint }, i) => (
                <Pressable
                  key={key}
                  onPress={() => setBecause(key)}
                  style={({ pressed }) => [styles.answer, i > 0 && styles.divided, pressed && styles.pressed]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: because === key }}
                >
                  <View style={[styles.ring, because === key && styles.on]} />
                  <View style={styles.flex}>
                    <ThemedText>{label}</ThemedText>
                    {hint ? (
                      <ThemedText variant="subhead" tone="muted">
                        {hint}
                      </ThemedText>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
          <Field label={MISTAKE.told} hint={MISTAKE.toldHint} value={told} onChangeText={setTold} multiline maxLength={1000} />
          <ThemedText tone="muted">{mistake.after}</ThemedText>
        </>
      ) : data || error ? (
        <ThemedText tone="muted">{data ? whyNotBack(photo) : error}</ThemedText>
      ) : (
        <ActivityIndicator color={colors.gold} style={styles.waiting} />
      )}
      <View style={styles.buttons}>
        <Button title={mistake?.can ? MISTAKE.leave : 'Close'} variant="secondary" style={styles.button} onPress={close} disabled={busy} />
        {mistake?.can ? <Button title={MISTAKE.putBack} style={styles.button} onPress={putBack} loading={busy} disabled={!because || !told.trim()} /> : null}
      </View>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.navy },
  // Clear of the grabber, and the buttons at the foot when there's room.
  content: { flexGrow: 1, paddingTop: space.xxxl, gap: space.lgx },
  android: { paddingTop: space.xl },
  flex: { flex: 1, gap: space.xxs },
  question: { gap: space.sm },
  answers: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  answer: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  pressed: { backgroundColor: colors.cardPressed },
  ring: { width: 22, height: 22, marginTop: 1, borderRadius: 11, borderWidth: 1.5, borderColor: colors.outline },
  on: { borderWidth: 7, borderColor: colors.gold },
  waiting: { marginTop: space.xl },
  buttons: { flexDirection: 'row', gap: space.md, marginTop: 'auto' },
  button: { flex: 1, paddingHorizontal: space.md }
});
