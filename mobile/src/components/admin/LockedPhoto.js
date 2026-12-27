import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Alert } from '../../lib/alert';
import { api } from '../../lib/api';
import { plainError } from '../../lib/plainError';
import { lockedFrom, MISTAKE, NOT_DOWN_YET, NOT_KEPT } from '../../lib/report';
import { clockTime } from '../../lib/tonight';
import { Button } from '../Button';
import { Field } from '../Form';
import { dayLabel } from './overview';
import { colors, radius, space, type } from '../../theme';

// A photo locked because someone in it may be under 18 (from a chat, a gallery,
// a profile or a group): what's known about it, and the reference once it's been
// reported. Until then, one that was locked by mistake can be put back
// (app/photo-mistake.js). There is deliberately no way to see it.
export function LockedPhoto({ photo, onSaved }) {
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const save = async () => {
    setBusy(true);
    try {
      await api.admin.photoReported(photo.id, reference.trim());
      await onSaved();
    } catch (e) {
      Alert.alert('Couldn’t save that', plainError(e));
    } finally {
      setBusy(false);
    }
  };

  const from = lockedFrom(photo);
  const facts = [
    [from.label, from.text],
    ['Where', photo.place],
    ['When', photo.sentAt ? `${dayLabel(photo.sentAt)} at ${clockTime(photo.sentAt)}` : 'Not known'],
    ['Reported by', photo.reason ? `${photo.reporter}: “${photo.reason}”` : photo.reporter],
    ...(photo.others || []).map((o) => ['Also reported by', `${o.reporter}: “${o.reason}”`]),
    ['Photo reference', photo.photoId]
  ];
  return (
    <View style={styles.card}>
      {facts.map(([label, value]) => (
        <View key={`${label} ${value}`}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value} selectable>
            {value}
          </Text>
        </View>
      ))}
      {photo.hidden === false ? <Text style={styles.value}>{NOT_DOWN_YET}</Text> : null}
      {photo.kept === false ? <Text style={styles.value}>{NOT_KEPT}</Text> : null}
      {photo.reportedAt ? (
        <Text style={styles.label} selectable>
          Reported {dayLabel(photo.reportedAt)}, reference {photo.reference}. Still locked and kept.
        </Text>
      ) : (
        <>
          <Field label="Reference they gave you" value={reference} onChangeText={setReference} maxLength={200} autoCorrect={false} />
          <Button title="Mark as reported" onPress={save} loading={busy} disabled={busy || reference.trim().length < 2} />
          {/* A website from before this sends no `mistake`. */}
          {photo.mistake ? (
            <>
              <View style={styles.rule} />
              <View style={styles.mistake}>
                <Text style={styles.title}>{MISTAKE.title}</Text>
                <Text style={styles.why}>{photo.mistake.can ? MISTAKE.body : photo.mistake.why}</Text>
              </View>
              {photo.mistake.can ? (
                <Button title={MISTAKE.open} variant="secondary" onPress={() => router.push({ pathname: '/photo-mistake', params: { id: photo.id } })} disabled={busy} />
              ) : null}
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, gap: space.md },
  label: { ...type.footnote, color: colors.textMuted },
  value: { ...type.callout, color: colors.text },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline },
  mistake: { gap: space.xxs },
  title: { ...type.callout, color: colors.text, fontWeight: '600' },
  why: { ...type.subhead, color: colors.textMuted }
});
