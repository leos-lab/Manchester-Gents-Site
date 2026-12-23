import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../../../src/lib/api';
import { Gutter } from '../../../../src/lib/layout';
import { memberSince } from '../../../../src/lib/format';
import { MemberAvatar } from '../../../../src/components/MemberAvatar';
import { Button } from '../../../../src/components/Button';
import { Chip } from '../../../../src/components/Chip';
import { Field } from '../../../../src/components/Form';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { SwitchRow, TextAction } from '../../../../src/components/admin/AdminUI';
import { lines } from '../../../../src/components/admin/overview';
import { adminColors } from '../../../../src/components/admin/tokens';
import { colors, radius, space, type } from '../../../../src/theme';
import { EmptyState } from '../../../../src/components/EmptyState';
import { SheetScrollView } from '../../../../src/components/SheetScrollView';
import { SplitView } from '../../../../src/components/SplitView';
import { AdminMember } from '../../../../src/screens/AdminMember';
import { openedByItself, useFoldToStack, useSelection, useSplit } from '../../../../src/lib/duo';

// Beside a side rail the list's gutter is the rail plus our own, a gutter
// wider than the header's search bar leaves; trim it so the two line up.
const railTrim = (gutter) => ({
  paddingLeft: gutter.paddingLeft > space.lg ? gutter.paddingLeft - space.lg : gutter.paddingLeft,
  paddingRight: gutter.paddingRight > space.lg ? gutter.paddingRight - space.lg : gutter.paddingRight
});

// Member directory with search, and profiles we added for people not signed
// up yet (someone who came along before joining, recorded by Instagram handle).
// With room (iPhone Duo unfolded), the chosen member opens beside the list;
// folding pushes them, unfolding brings them back (src/lib/duo.js).
export default function AdminMembers() {
  const router = useRouter();
  // ?filter=new (from "See who" on the overview): gents who joined this week.
  const { filter: filterParam } = useLocalSearchParams();
  const [filter, setFilter] = useState(filterParam === 'new' ? 'new' : null);
  const searchBar = useRef(null);
  const split = useSplit();
  const [selected, select] = useSelection('members');
  const memberHref = (m) => ({ pathname: '/home/admin/member/[id]', params: { id: m.id, pane: 'members' } });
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

  // Back on the list (from a member removed, edited or made an admin): load
  // it again, so it doesn't show him as he was. The first focus is the
  // search effect's load above.
  const loadNow = useRef(load);
  loadNow.current = load;
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) loadNow.current();
      focusedBefore.current = true;
    }, [])
  );

  const addPlaceholder = async () => {
    try {
      const handle = draft.instagramHandle.trim().replace(/^@/, '');
      await api.admin.addPlaceholders([{ firstName: draft.firstName.trim(), instagramHandle: handle }]);
      setDraft({ firstName: '', instagramHandle: '' });
      setAdding(false);
      setPlaceholders(true);
      setQ(handle);
      searchBar.current?.setText(handle);
    } catch (e) {
      Alert.alert('Couldn’t add him', e.message);
    }
  };

  // Joined in the last 7 days (lib/memberCounts.js), newest first, those
  // without a reference photo first.
  const weekAgo = Date.now() - 7 * 86_400_000;
  const shown = (members || []).filter((m) => filter !== 'new' || (!m.isPlaceholder && new Date(m.memberSince).getTime() >= weekAgo));
  if (filter === 'new') shown.sort((a, b) => Number(Boolean(a.referencePhotoUrl)) - Number(Boolean(b.referencePhotoUrl)));
  const countLine =
    members?.length === 200 && filter !== 'new'
      ? 'First 200 matches'
      : filter === 'new'
        ? `${shown.length} joined this week. ${shown.filter((m) => !m.referencePhotoUrl).length} without a reference photo, shown first.`
        : `${shown.length} ${shown.length === 1 ? 'member' : 'members'}`;

  // Two panes: never an empty "No member open" pane, and never a member the
  // list no longer shows (after a search or a filter): the first one in the
  // list opens instead (M-R2).
  const firstShown = shown[0]?.id;
  const selectedShown = Boolean(selected && shown.some((m) => m.id === selected.id));
  useEffect(() => {
    if (!split || !members || selectedShown) return;
    select(firstShown ? openedByItself({ id: firstShown }) : null);
  }, [split, members, filter, selectedShown, firstShown]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = (
    <Gutter base={space.lg}>
      {(gutter) => (
        <FlatList
          style={styles.screen}
          contentInsetAdjustmentBehavior="automatic"
          // Beside the folded Duo's side rail the header's search ends a
          // gutter short of the rail; the list ends there too (L-R2).
          contentContainerStyle={[styles.content, gutter, !split && railTrim(gutter)]}
          data={shown}
          // The form for a gent not signed up yet is at the top of the list.
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          keyboardDismissMode="on-drag"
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
              {filter === 'new' ? (
                <Chip
                  label="Joined this week"
                  symbol="xmark"
                  tone="gold"
                  onPress={() => setFilter(null)}
                  accessibilityLabel="Joined this week. Tap to show everyone."
                />
              ) : null}
              <ListGroup>
                <SwitchRow
                  title="Include people not signed up yet"
                  description="Profiles we added for gents who came before joining."
                  value={placeholders}
                  onValueChange={setPlaceholders}
                />
              </ListGroup>
              {adding ? (
                <View style={styles.addForm}>
                  <Field label="First name" value={draft.firstName} onChangeText={(firstName) => setDraft((d) => ({ ...d, firstName }))} />
                  <Field
                    label="Instagram handle"
                    value={draft.instagramHandle}
                    onChangeText={(instagramHandle) => setDraft((d) => ({ ...d, instagramHandle }))}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Button title="Add him" onPress={addPlaceholder} disabled={!draft.firstName.trim() || draft.instagramHandle.trim().length < 2} />
                  <Button
                    title="Cancel"
                    variant="ghost"
                    onPress={() => {
                      setAdding(false);
                      setDraft({ firstName: '', instagramHandle: '' });
                    }}
                  />
                </View>
              ) : (
                <Button title="Add someone not signed up yet" variant="ghost" onPress={() => setAdding(true)} />
              )}
              {members ? (
                <View style={styles.countRow}>
                  <Text style={[styles.count, styles.countText]}>{countLine}</Text>
                  {/* The iOS 26 search's close button empties the field
                      without telling the app, so there's always a way back. */}
                  {q.trim() ? (
                    <TextAction
                      title="Show everyone"
                      onPress={() => {
                        setQ('');
                        searchBar.current?.clearText();
                        searchBar.current?.blur();
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          extraData={split && selected?.id}
          renderItem={({ item: m, index }) => (
            <View
              style={[styles.cell, index === 0 && styles.first, index === shown.length - 1 && styles.last, split && selected?.id === m.id && styles.selected]}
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
    <>
      {/* The search lives in the header, as on the members wall: a field just
          under the see-through header lost taps on its top half (H3). */}
      {/* Two panes: a solid header across both, so its blurred band doesn't
          cover only the list while the title sits over both (L12). */}
      <Stack.Screen
        options={{
          ...(split
            ? { headerTransparent: false, headerStyle: { backgroundColor: colors.navy } }
            : { headerTransparent: process.env.EXPO_OS === 'ios', headerStyle: process.env.EXPO_OS === 'ios' ? undefined : { backgroundColor: colors.navy } }),
          headerSearchBarOptions: {
            ref: searchBar,
            placeholder: 'Search name, @handle or email',
            onChangeText: (e) => setQ(e.nativeEvent.text),
            onCancelButtonPress: () => setQ(''),
            onClose: () => setQ(''),
            barTintColor: colors.card,
            hideWhenScrolling: false,
            // Under the title, with a Cancel that tells the app: the iOS 26
            // toolbar search's close button emptied the field without any
            // event, leaving the results filtered (F3).
            placement: 'stacked',
            tintColor: colors.gold,
            textColor: colors.text,
            headerIconColor: colors.textMuted,
            autoCapitalize: 'none'
          }
        }}
      />
      <SplitView
        split={split}
        scrolls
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
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingBottom: space.tabBarClearance },
  header: { gap: space.md, paddingVertical: space.lg },
  addForm: { gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  count: { ...type.footnote, color: colors.textFaint, marginLeft: space.xs },
  countRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space.md },
  countText: { flexShrink: 1 },
  cell: { backgroundColor: colors.card, overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  // The member open beside the list.
  selected: { backgroundColor: adminColors.goldWash, borderLeftWidth: 3, borderLeftColor: colors.gold },
  noMember: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy }
});
