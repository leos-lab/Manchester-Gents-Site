import { useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../../src/lib/api';
import { Gutter } from '../../../src/lib/layout';
import { memberSince } from '../../../src/lib/format';
import { MemberAvatar } from '../../../src/components/MemberAvatar';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { SwitchRow } from '../../../src/components/admin/AdminUI';
import { lines } from '../../../src/components/admin/overview';
import { adminColors } from '../../../src/components/admin/tokens';
import { colors, radius, space, type } from '../../../src/theme';
import { useKeyboardDone } from '../../../src/components/KeyboardDone';
import { EmptyState } from '../../../src/components/EmptyState';
import { SplitView } from '../../../src/components/SplitView';
import { AdminMember } from '../../../src/screens/AdminMember';
import { useFoldToStack, useSelection, useSplit } from '../../../src/lib/duo';

// Member directory with search, and profiles we added for people not signed
// up yet (someone who came along before joining, recorded by Instagram handle).
// With room (iPhone Duo unfolded), the chosen member opens beside the list;
// folding pushes them, unfolding brings them back (src/lib/duo.js).
export default function AdminMembers() {
  const keyboard = useKeyboardDone();
  const router = useRouter();
  const split = useSplit();
  const [selected, select] = useSelection('members');
  const memberHref = (m) => ({ pathname: '/admin/member/[id]', params: { id: m.id, pane: 'members' } });
  useFoldToStack({ split, selected, href: memberHref });
  const openMember = (id) => {
    select({ id });
    if (!split) router.push(memberHref({ id }));
  };
  const [q, setQ] = useState('');
  const [placeholders, setPlaceholders] = useState(false);
  const [members, setMembers] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ firstName: '', instagramHandle: '' });

  const load = () =>
    api.admin
      .members(q.trim(), { placeholders })
      .then(({ members: list }) => setMembers(list))
      .catch(() => {});

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, placeholders]);

  const addPlaceholder = async () => {
    try {
      const handle = draft.instagramHandle.trim().replace(/^@/, '');
      await api.admin.addPlaceholders([{ firstName: draft.firstName.trim(), instagramHandle: handle }]);
      setDraft({ firstName: '', instagramHandle: '' });
      setAdding(false);
      setPlaceholders(true);
      setQ(handle);
    } catch (e) {
      Alert.alert('Couldn’t add him', e.message);
    }
  };

  const list = (
    <Gutter base={space.lg}>
      {(gutter) => (
        <FlatList
          style={styles.screen}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={[styles.content, gutter]}
          data={members || []}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={colors.gold}
            />
          }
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
              />
                {keyboard.bar}
              <ListGroup>
                <SwitchRow title="Include people not signed up yet" description="Profiles we added for gents who came before joining." value={placeholders} onValueChange={setPlaceholders} />
              </ListGroup>
              {adding ? (
                <View style={styles.addForm}>
                  <Field label="First name" value={draft.firstName} onChangeText={(firstName) => setDraft((d) => ({ ...d, firstName }))} />
                  <Field label="Instagram handle" value={draft.instagramHandle} onChangeText={(instagramHandle) => setDraft((d) => ({ ...d, instagramHandle }))} autoCapitalize="none" autoCorrect={false} />
                  <Button title="Add him" onPress={addPlaceholder} disabled={!draft.firstName.trim() || draft.instagramHandle.trim().length < 2} />
                </View>
              ) : (
                <Button title="Add someone not signed up yet" variant="ghost" onPress={() => setAdding(true)} />
              )}
              {members ? <Text style={styles.count}>{members.length === 200 ? 'First 200 matches' : `${members.length} members`}</Text> : null}
            </View>
          }
          extraData={split && selected?.id}
          renderItem={({ item: m, index }) => (
            <View
              style={[
                styles.cell,
                index === 0 && styles.first,
                index === members.length - 1 && styles.last,
                split && selected?.id === m.id && styles.selected
              ]}
            >
              <ListRow
                left={<MemberAvatar member={m} size={40} />}
                title={m.name}
                subtitle={lines(
                  m.instagramHandle ? `@${m.instagramHandle}` : m.email,
                  m.isPlaceholder ? 'Not signed up yet' : `Joined in ${memberSince(m.memberSince)}`,
                  m.chatBanned ? 'Banned from chat' : null
                )}
                onPress={() => openMember(m.id)}
              />
            </View>
      )}
    />
      )}
    </Gutter>
  );

  return (
    <SplitView
      split={split}
      list={list}
      detail={
        selected ? (
          <AdminMember
            key={selected.id}
            id={selected.id}
            embedded
            onRemoved={() => {
              select(null);
              load();
            }}
          />
        ) : (
          <View style={styles.noMember}>
            <EmptyState symbol="person.2" title="No member open" message="Choose a member from the list." />
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingBottom: space.tabBarClearance },
  header: { gap: space.md, paddingVertical: space.lg },
  search: { backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, fontSize: type.callout.fontSize, paddingHorizontal: space.lg, paddingVertical: space.md },
  addForm: { gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  count: { ...type.footnote, color: colors.textFaint, marginLeft: space.xs },
  cell: { backgroundColor: colors.card, overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  // The member open beside the list.
  selected: { backgroundColor: adminColors.goldWash, borderLeftWidth: 3, borderLeftColor: colors.gold },
  noMember: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy }
});
