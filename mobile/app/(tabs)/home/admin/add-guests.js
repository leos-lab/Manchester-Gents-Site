import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api, request } from '../../../../src/lib/api';
import { lines } from '../../../../src/components/admin/overview';
import { addableMembers, listStatuses } from '../../../../src/lib/door';
import { useSheetPadding } from '../../../../src/lib/layout';
import { useDiscardGuard } from '../../../../src/lib/useDiscardGuard';
import { firstName } from '../../../../src/lib/format';
import { MemberAvatar } from '../../../../src/components/MemberAvatar';
import { Button } from '../../../../src/components/Button';
import { Field } from '../../../../src/components/Form';
import { Icon } from '../../../../src/components/Icon';
import { ListRow } from '../../../../src/components/ListGroup';
import { colors, radius, space, type } from '../../../../src/theme';
import { useKeyboardDone } from '../../../../src/components/KeyboardDone';
import { TextInput } from '../../../../src/components/TextInput';
import { SheetCancel } from '../../../../src/components/SheetCancel';
import { SheetScrollView } from '../../../../src/components/SheetScrollView';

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
  const padding = useSheetPadding(space.lg);
  const [q, setQ] = useState('');
  const [members, setMembers] = useState([]);
  const [loaded, setLoaded] = useState(false);
  // Who's on the list already, id -> status: those going aren't offered.
  const [existing, setExisting] = useState(new Map());
  const [picked, setPicked] = useState(new Map());
  const [busy, setBusy] = useState(false);
  // A pasted list or a gent typed in isn't thrown away without asking.
  const typed = Boolean(several?.trim() || newGuest?.instagramHandle.trim() || newGuest?.firstName.trim());
  const leave = useDiscardGuard(typed, { busy, title: 'Discard what you’ve typed?', message: 'No one has been added yet.' });

  useEffect(() => {
    api.admin
      .event(eventId)
      .then(({ attendees }) => setExisting(listStatuses(attendees)))
      .catch(() => {});
  }, [eventId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api.admin
        .members(q.trim(), { placeholders: true })
        .then(({ members: list }) => setMembers(list))
        .catch(() => {})
        .finally(() => setLoaded(true));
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

  // A gent on the waiting list, or who gave his place back, is moved to
  // going when he's added. The server does that itself; one that left him as
  // he was lists him under `skipped`, so he's moved here.
  const moveToGoing = async (result) => {
    const stuck = (result?.skipped || []).map((u) => u.id).filter((id) => existing.get(id) && existing.get(id) !== 'CONFIRMED');
    for (const id of stuck) await api.admin.setGuestStatus(eventId, id, 'CONFIRMED');
  };

  // At the door, everyone added has just walked in. One the server won't
  // tick because he isn't going (409: still on the waiting list) is moved
  // to going first, then ticked.
  const markHere = async (ids) => {
    const failed = [];
    for (const id of ids) {
      try {
        await api.admin.door(eventId, id, true);
      } catch (e) {
        try {
          if (e.status !== 409) throw e;
          await api.admin.setGuestStatus(eventId, id, 'CONFIRMED');
          await api.admin.door(eventId, id, true);
        } catch {
          failed.push(id);
        }
      }
    }
    if (failed.length) {
      Alert.alert(
        failed.length === ids.length ? 'Added, but not marked as here' : `${failed.length} not marked as here`,
        'They’re on the guest list. Tap them on the door list to mark them as here.'
      );
    }
  };

  const add = async () => {
    setBusy(true);
    try {
      const ids = [...picked.keys()];
      const result = await api.admin.addGuests(eventId, ids);
      await moveToGoing(result);
      if (door) await markHere(ids);
      if (leave()) router.back();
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
      await moveToGoing(result);
      if (door) await markHere(ids);
      if (leave()) router.back();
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
        parts.push(
          `${stats.createdPlaceholders.length} ${stats.createdPlaceholders.length === 1 ? 'wasn’t' : 'weren’t'} signed up yet, so we added a profile for ${stats.createdPlaceholders.length === 1 ? 'him' : 'them'}.`
        );
      }
      if (stats.already?.length) parts.push(`${stats.already.length} ${stats.already.length === 1 ? 'was' : 'were'} already on it.`);
      if (stats.skipped?.length) parts.push(`${stats.skipped.length} ${stats.skipped.length === 1 ? 'line was' : 'lines were'} skipped (no handle).`);
      Alert.alert('Done', parts.join(' '));
      if (leave()) router.back();
    } catch (e) {
      Alert.alert('Couldn’t add them', e.message);
      setBusy(false);
    }
  };

  if (several !== null) {
    return (
      <SheetScrollView
        style={styles.screen}
        contentContainerStyle={[styles.form, padding]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Stack.Screen options={{ title: 'Add several from a list' }} />
        <SheetCancel done={{ label: 'Add', onPress: addSeveral, disabled: busy || !several.trim() }} />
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
      </SheetScrollView>
    );
  }

  if (newGuest) {
    const handleOk = newGuest.instagramHandle.trim().replace(/^@/, '').length >= 2;
    const ready = Boolean(newGuest.firstName.trim()) && handleOk;
    return (
      <SheetScrollView
        style={styles.screen}
        contentContainerStyle={[styles.form, padding]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Stack.Screen options={{ title: 'Not signed up yet' }} />
        <SheetCancel done={{ label: 'Add', onPress: addNew, disabled: busy || !ready }} />
        <Text style={styles.hint}>We add a profile for him and put him on the guest list. It’s matched to his Instagram handle if he joins later.</Text>
        <Field label="First name" value={newGuest.firstName} onChangeText={(firstName) => setNewGuest((g) => ({ ...g, firstName }))} />
        <Field
          label="Instagram handle"
          value={newGuest.instagramHandle}
          onChangeText={(instagramHandle) => setNewGuest((g) => ({ ...g, instagramHandle }))}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button title={door ? 'Add and mark as here' : 'Add to the guest list'} onPress={addNew} loading={busy} disabled={!ready} />
        <Button title="Back to search" variant="ghost" onPress={() => setNewGuest(null)} disabled={busy} />
      </SheetScrollView>
    );
  }

  const shown = addableMembers(members, existing);
  const pickedNames = [...picked.values()].map((m) => firstName(m.name) || m.name);
  const them = picked.size === 1 ? 'him' : 'them';
  const status = picked.size
    ? `${nameList(pickedNames)} ${picked.size === 1 ? 'is' : 'are'} ticked. Tap Add at the top to ${door ? `add and mark ${them} as here` : `put ${them} on the guest list`}.`
    : door
      ? 'Tick each gent who has just arrived, then tap Add. They’re marked as here.'
      : 'Tick each gent to add, then tap Add at the top.';
  const openNewGuest = () => {
    const typed = q.trim();
    setNewGuest(typed.startsWith('@') ? { firstName: '', instagramHandle: typed.slice(1) } : { firstName: typed, instagramHandle: '' });
  };

  // The list is the sheet's root (a form sheet sizes its first scroll view;
  // a flex View around a FlatList was laid out with no height, so the rows
  // drew over the search box). The search stays pinned at the top, and Add
  // is the sheet's own button, so nothing floats over the rows.
  return (
    <>
      <Stack.Screen options={{ title: door ? 'Add at the door' : 'Add a gent' }} />
      <SheetCancel done={{ label: picked.size ? `Add ${picked.size}` : 'Add', onPress: add, disabled: busy || !picked.size }} />
      <FlatList
        style={styles.screen}
        contentContainerStyle={[styles.listContent, padding]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickyHeaderIndices={[0]}
        data={shown}
        keyExtractor={(m) => m.id}
        extraData={picked}
        ListHeaderComponent={
          <View style={styles.header}>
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
              returnKeyType="search"
              accessibilityLabel="Search members"
            />
            {keyboard.bar}
            <Text style={styles.status} accessibilityLiveRegion="polite">
              {busy ? 'Adding…' : status}
            </Text>
          </View>
        }
        renderItem={({ item: m, index }) => (
          <View style={[styles.cell, index === 0 && styles.first, index === shown.length - 1 && styles.last]}>
            <ListRow
              left={<MemberAvatar member={m} size={36} />}
              title={m.name}
              subtitle={lines(
                m.instagramHandle ? `@${m.instagramHandle}` : null,
                m.isPlaceholder ? 'Not signed up yet' : null,
                existing.get(m.id) === 'WAITLISTED' ? 'On the waiting list' : existing.get(m.id) === 'CANCELLED' ? 'Gave his place back' : null
              )}
              right={picked.has(m.id) ? <Icon name="checkmark.circle.fill" size={22} color={colors.gold} /> : <Text style={styles.add}>Add</Text>}
              chevron={false}
              accessibilityLabel={`${m.name}${picked.has(m.id) ? ', ticked' : ''}`}
              onPress={() => toggle(m)}
            />
          </View>
        )}
        ListEmptyComponent={
          !loaded ? (
            <ActivityIndicator color={colors.gold} style={styles.loading} />
          ) : (
            <Text style={styles.empty}>{q.trim() ? `No one matches “${q.trim()}”.` : 'Everyone is already on the guest list.'}</Text>
          )
        }
        ListFooterComponent={<Button title="Not signed up yet? Add him by Instagram handle" variant="ghost" onPress={openNewGuest} style={styles.footer} />}
      />
    </>
  );
}

// "Alfie", "Alfie and Bertie", "Alfie, Bertie and Kit", "Alfie, Bertie and 3 more".
function nameList(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  form: { paddingTop: space.lg, gap: space.md },
  listContent: { flexGrow: 1 },
  // Navy behind the pinned search, so rows scroll under it rather than through it.
  header: { backgroundColor: colors.navy, paddingTop: space.lg, paddingBottom: space.md, gap: space.sm },
  search: {
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    color: colors.text,
    fontSize: type.callout.fontSize,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  status: { ...type.footnote, color: colors.textMuted, marginHorizontal: space.xs },
  cell: { backgroundColor: colors.card, overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  add: { color: colors.gold, fontWeight: '600' },
  hint: { ...type.subhead, color: colors.textMuted },
  empty: { ...type.subhead, color: colors.textMuted, textAlign: 'center', marginVertical: space.xl },
  loading: { marginVertical: space.xl },
  footer: { marginTop: space.md },
  paste: { minHeight: 160 }
});
