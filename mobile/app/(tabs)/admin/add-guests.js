import { useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../../src/lib/api';
import { useSheetPadding } from '../../../src/lib/layout';
import { MemberAvatar } from '../../../src/components/MemberAvatar';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { Icon } from '../../../src/components/Icon';
import { ListRow } from '../../../src/components/ListGroup';
import { colors, radius, space } from '../../../src/theme';
import { useKeyboardDone } from '../../../src/components/KeyboardDone';

// Search members (placeholders included) and add them to an event's guest list.
// From the door list (?door=1) they're also marked as here, and someone who
// isn't a member yet can be added by Instagram handle (as a placeholder).
export default function AddGuests() {
  const keyboard = useKeyboardDone();
  const { eventId, door: doorParam } = useLocalSearchParams();
  const door = doorParam === '1';
  const [newGuest, setNewGuest] = useState(null); // { firstName, instagramHandle }
  const router = useRouter();
  const gutter = useSheetPadding(space.lg);
  const [q, setQ] = useState('');
  const [members, setMembers] = useState([]);
  const [existing, setExisting] = useState(new Set());
  const [picked, setPicked] = useState(new Map());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.admin
      .event(eventId)
      .then(({ attendees }) => setExisting(new Set(attendees.map((a) => a.member.id))))
      .catch(() => {});
  }, [eventId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api.admin
        .members(q.trim(), { placeholders: true })
        .then(({ members: list }) => setMembers(list))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const toggle = (m) =>
    setPicked((current) => {
      const next = new Map(current);
      if (next.has(m.id)) next.delete(m.id);
      else next.set(m.id, m);
      return next;
    });

  // At the door, everyone added has just walked in.
  const markHere = async (ids) => {
    const failed = [];
    for (const id of ids) {
      try {
        await api.admin.door(eventId, id, true);
      } catch {
        failed.push(id);
      }
    }
    if (failed.length) {
      Alert.alert('Added, but not marked as here', 'Tap them on the door list to mark them as here.');
    }
  };

  const add = async () => {
    setBusy(true);
    try {
      const ids = [...picked.keys()];
      await api.admin.addGuests(eventId, ids);
      if (door) await markHere(ids);
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t add guests', e.message);
      setBusy(false);
    }
  };

  // Someone who isn't a member yet: a placeholder (as on Members), then added
  // to the list by handle. An existing placeholder with that handle is reused.
  const addNew = async () => {
    const handle = newGuest.instagramHandle.trim().replace(/^@/, '').toLowerCase();
    setBusy(true);
    try {
      await api.admin.addPlaceholders([{ firstName: newGuest.firstName.trim(), instagramHandle: handle }]);
      const result = await api.admin.addGuestByHandle(eventId, handle);
      const ids = [...(result.created || []), ...(result.skipped || [])].map((u) => u.id);
      if (door) await markHere(ids);
      router.back();
    } catch (e) {
      Alert.alert(`Couldn’t add @${handle}`, e.message);
      setBusy(false);
    }
  };

  if (newGuest) {
    return (
      <View style={[styles.screen, gutter]}>
        <Stack.Screen options={{ title: 'Not a member yet' }} />
        <Text style={styles.hint}>They’re added to the guest list as a placeholder, matched to their Instagram handle if they join later.</Text>
        <Field label="First name" value={newGuest.firstName} onChangeText={(firstName) => setNewGuest((g) => ({ ...g, firstName }))} />
        <Field
          label="Instagram handle"
          value={newGuest.instagramHandle}
          onChangeText={(instagramHandle) => setNewGuest((g) => ({ ...g, instagramHandle }))}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          title={door ? 'Add and mark as here' : 'Add to the guest list'}
          onPress={addNew}
          loading={busy}
          disabled={!newGuest.firstName.trim() || newGuest.instagramHandle.trim().replace(/^@/, '').length < 2}
        />
        <Button title="Back to search" variant="ghost" onPress={() => setNewGuest(null)} disabled={busy} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, gutter]}>
      <Stack.Screen options={{ title: door ? 'Add at the door' : 'Add guests' }} />
      <TextInput
          {...keyboard.inputProps}
        style={styles.search}
        placeholder="Search name, @handle or email"
        placeholderTextColor={colors.textFaint}
        value={q}
        onChangeText={setQ}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      {keyboard.bar}
      <FlatList
        style={styles.list}
        data={members.filter((m) => !existing.has(m.id))}
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: m }) => (
          <ListRow
            left={<MemberAvatar member={m} size={36} />}
            title={m.name}
            subtitle={[m.instagramHandle ? `@${m.instagramHandle}` : null, m.isPlaceholder ? 'Placeholder' : null].filter(Boolean).join(' · ')}
            right={picked.has(m.id) ? <Icon name="checkmark.circle.fill" size={22} color={colors.gold} /> : <Text style={styles.add}>Add</Text>}
            chevron={false}
            onPress={() => toggle(m)}
          />
        )}
      />
      <Button
        title="Not a member yet? Add by Instagram handle"
        variant="ghost"
        onPress={() => {
          const typed = q.trim();
          setNewGuest(typed.startsWith('@') ? { firstName: '', instagramHandle: typed.slice(1) } : { firstName: typed, instagramHandle: '' });
        }}
      />
      <Button
        title={
          picked.size
            ? `Add ${picked.size} ${picked.size === 1 ? 'guest' : 'guests'}${door ? ' and mark as here' : ''}`
            : 'Select guests'
        }
        onPress={add}
        disabled={!picked.size}
        loading={busy}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy, paddingTop: space.lg, gap: space.md },
  search: { backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, fontSize: 16, paddingHorizontal: space.lg, paddingVertical: 12 },
  list: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg },
  add: { color: colors.gold, fontWeight: '600' },
  hint: { color: colors.textMuted, fontSize: 15, lineHeight: 21 },
  button: { marginBottom: space.xl }
});
