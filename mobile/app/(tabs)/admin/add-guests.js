import { useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api, request } from '../../../src/lib/api';
import { lines } from '../../../src/components/admin/overview';
import { useSheetPadding } from '../../../src/lib/layout';
import { MemberAvatar } from '../../../src/components/MemberAvatar';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { Icon } from '../../../src/components/Icon';
import { ListRow } from '../../../src/components/ListGroup';
import { colors, radius, space, type } from '../../../src/theme';
import { useKeyboardDone } from '../../../src/components/KeyboardDone';

// Add a gent: search members (and people not signed up yet) and add them to
// a night's guest list. From the door list (?door=1) they're also marked as
// here. Someone not signed up yet can be added by Instagram handle (we add a
// profile for him), and ?several=1 opens "Add several from a list", as on
// the website.
export default function AddGuests() {
  const keyboard = useKeyboardDone();
  const { eventId, door: doorParam, several: severalParam } = useLocalSearchParams();
  const door = doorParam === '1';
  const [several, setSeveral] = useState(severalParam === '1' ? '' : null); // the pasted list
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
      Alert.alert('Couldn’t add them', e.message);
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

  // Add several from a pasted list: one gent a line, "Name, @handle".
  const addSeveral = async () => {
    setBusy(true);
    try {
      const { stats } = await request(`/api/admin/events/${encodeURIComponent(eventId)}/attendees`, { method: 'POST', body: { placeholderTable: several } });
      const parts = [`Added ${stats.added.length} to the guest list.`];
      if (stats.createdPlaceholders?.length) {
        parts.push(`${stats.createdPlaceholders.length} ${stats.createdPlaceholders.length === 1 ? 'wasn’t' : 'weren’t'} signed up yet, so we added a profile for ${stats.createdPlaceholders.length === 1 ? 'him' : 'them'}.`);
      }
      if (stats.already?.length) parts.push(`${stats.already.length} ${stats.already.length === 1 ? 'was' : 'were'} already on it.`);
      if (stats.skipped?.length) parts.push(`${stats.skipped.length} ${stats.skipped.length === 1 ? 'line was' : 'lines were'} skipped (no handle).`);
      Alert.alert('Done', parts.join(' '));
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t add them', e.message);
      setBusy(false);
    }
  };

  if (several !== null) {
    return (
      <View style={[styles.screen, gutter]}>
        <Stack.Screen options={{ title: 'Add several from a list' }} />
        <Field
          label="Paste the list"
          hint="One gent a line: his name, a comma, then his Instagram handle. Anyone not signed up yet gets a profile we add for him."
          value={several}
          onChangeText={setSeveral}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={'Hugo Marsh, @hugo.marsh\nKit Nolan, @kitnolan'}
          inputStyle={styles.paste}
        />
        <Button title="Add them" onPress={addSeveral} loading={busy} disabled={!several.trim()} />
        <Button title="Add one gent instead" variant="ghost" onPress={() => setSeveral(null)} disabled={busy} />
      </View>
    );
  }

  if (newGuest) {
    return (
      <View style={[styles.screen, gutter]}>
        <Stack.Screen options={{ title: 'Not signed up yet' }} />
        <Text style={styles.hint}>We add a profile for him and put him on the guest list. It’s matched to his Instagram handle if he joins later.</Text>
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
      <Stack.Screen options={{ title: door ? 'Add at the door' : 'Add a gent' }} />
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
            subtitle={lines(m.instagramHandle ? `@${m.instagramHandle}` : null, m.isPlaceholder ? 'Not signed up yet' : null)}
            right={picked.has(m.id) ? <Icon name="checkmark.circle.fill" size={22} color={colors.gold} /> : <Text style={styles.add}>Add</Text>}
            chevron={false}
            onPress={() => toggle(m)}
          />
        )}
      />
      <Button
        title="Not signed up yet? Add him by Instagram handle"
        variant="ghost"
        onPress={() => {
          const typed = q.trim();
          setNewGuest(typed.startsWith('@') ? { firstName: '', instagramHandle: typed.slice(1) } : { firstName: typed, instagramHandle: '' });
        }}
      />
      <Button
        title={
          picked.size
            ? `Add ${picked.size} ${picked.size === 1 ? 'gent' : 'gents'}${door ? ' and mark as here' : ''}`
            : 'Choose who to add'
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
  search: { backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, fontSize: type.callout.fontSize, paddingHorizontal: space.lg, paddingVertical: space.md },
  list: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg },
  add: { color: colors.gold, fontWeight: '600' },
  hint: { ...type.subhead, color: colors.textMuted },
  button: { marginBottom: space.xl },
  paste: { minHeight: 160 }
});
