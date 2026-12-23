import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../lib/alert';
import { api } from '../../lib/api';
import { plainError } from '../../lib/plainError';
import { clockTime } from '../../lib/tonight';
import { Button } from '../Button';
import { Field } from '../Form';
import { dayLabel } from './overview';
import { colors, radius, space, type } from '../../theme';

// A chat photo locked because someone in it may be under 18: what's known
// about it, and the reference once it's been reported. There is deliberately
// no way to see it.
export function LockedPhoto({ photo, onSaved }) {
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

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

  const facts = [
    ['Sent by', photo.sender.email ? `${photo.sender.name} (${photo.sender.email})` : photo.sender.name],
    ['Where', photo.place],
    ['When', `${dayLabel(photo.sentAt)} at ${clockTime(photo.sentAt)}`],
    ['Reported by', photo.reason ? `${photo.reporter}: “${photo.reason}”` : photo.reporter],
    ['Photo reference', photo.photoId]
  ];
  return (
    <View style={styles.card}>
      {facts.map(([label, value]) => (
        <View key={label}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value} selectable>
            {value}
          </Text>
        </View>
      ))}
      {photo.reportedAt ? (
        <Text style={styles.label} selectable>
          Reported {dayLabel(photo.reportedAt)}, reference {photo.reference}. Still locked and kept.
        </Text>
      ) : (
        <>
          <Field label="Reference they gave you" value={reference} onChangeText={setReference} maxLength={200} autoCorrect={false} />
          <Button title="Mark as reported" onPress={save} loading={busy} disabled={busy || reference.trim().length < 2} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, gap: space.md },
  label: { ...type.footnote, color: colors.textMuted },
  value: { ...type.callout, color: colors.text }
});
