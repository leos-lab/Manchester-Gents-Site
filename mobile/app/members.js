import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/lib/api';
import { nightName } from '../src/lib/tonight';
import { useSplit } from '../src/lib/duo';
import { useTabHref } from '../src/lib/useNightActions';
import { Button } from '../src/components/Button';
import { Chip } from '../src/components/Chip';
import { EmptyState } from '../src/components/EmptyState';
import { PreviewLink } from '../src/components/PreviewLink';
import { SearchField, searchPageOptions } from '../src/components/SearchField';
import { NightSentence, Portrait } from '../src/components/night';
import { colors, space, type, MAX_CONTENT_WIDTH } from '../src/theme';
import { TextAction as TextLink } from '../src/components/admin/AdminUI';

const GAP_X = 14;
const WALL_WIDTH = MAX_CONTENT_WIDTH + 244;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The members wall, as on the website: every gent's portrait (a gold dot
// means you've been to a night together), filtered to everyone, new members,
// the gents you've met or who's going to the next night, and a search by name
// or Instagram. GET /api/v1/members, 60 at a time. Open it on a filter with
// /members?filter=met.
const FILTERS = ['everyone', 'new', 'met', 'going'];

//
// This route is the one over the tabs (a members link), where a header search
// bar would leave a bar behind it (SearchField.js): the search is a field in
// the page. In a tab (app/(tabs)/<tab>/members.js) it's in the header.
export default function MembersOverTabs() {
  return (
    <View style={styles.screen}>
      <MembersWall overTabs />
    </View>
  );
}

export function MembersWall({ overTabs = false }) {
  const params = useLocalSearchParams();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const split = useSplit();
  // A profile opens inside the tab the wall is in (N10).
  const href = useTabHref();
  const [query, setQuery] = useState('');
  const searchBar = useRef(null);
  const clearSearch = () => {
    setQuery('');
    searchBar.current?.clearText?.(); // the header's only
    searchBar.current?.blur();
  };
  const [filter, setFilter] = useState(FILTERS.includes(params.filter) ? params.filter : 'everyone');
  const [page, setPage] = useState(null); // { members, total, nextCursor, ... } for the current filter + search
  const [club, setClub] = useState(null); // { total, met, nextNight } from the last unfiltered load
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const ticket = useRef(0);

  const q = query.trim().replace(/^@/, '');
  const search = q.length >= 2 ? q : '';

  const load = useCallback(
    async ({ cursor = null } = {}) => {
      const mine = cursor ? ticket.current : ++ticket.current;
      setLoading(true);
      try {
        const reply = await api.members({ filter, q: search, cursor });
        if (mine !== ticket.current) return;
        setError(null);
        setClub((c) => ({
          total: reply.clubTotal ?? c?.total ?? null,
          met: reply.metCount,
          nextNight: reply.nextNight
        }));
        setPage((p) => {
          if (!cursor || !p) return reply;
          const seen = new Set(p.members.map((m) => m.id));
          return { ...reply, members: [...p.members, ...reply.members.filter((m) => !seen.has(m.id))] };
        });
      } catch (e) {
        if (mine === ticket.current) setError(e.message);
      } finally {
        if (mine === ticket.current) setLoading(false);
      }
    },
    [filter, search]
  );

  // A new filter or search starts again from the top (search a moment after the last key).
  useEffect(() => {
    const timer = setTimeout(() => load(), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  // Back on the wall: refresh what's shown (the reply may come from the 60 s cache).
  const latestLoad = useRef(load);
  latestLoad.current = load;
  const loaded = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (loaded.current) latestLoad.current();
      loaded.current = true;
    }, [])
  );

  const more = () => {
    if (!loading && page?.nextCursor) load({ cursor: page.nextCursor });
  };

  const inner = Math.min(width - insets.left - insets.right, MAX_CONTENT_WIDTH + 200) - 2 * space.gutter;
  const fit = inner >= 900 ? 6 : inner >= 640 ? 5 : inner >= 420 ? 4 : 3;
  // Unfolded iPhone Duo (room for two panes): an even number of columns, so
  // the fold falls between portraits rather than through one.
  const columns = split && fit % 2 ? (fit >= 5 ? fit - 1 : fit + 1) : fit;
  const tile = Math.floor((inner - GAP_X * (columns - 1)) / columns);
  const metCount = club?.met || 0;
  const next = club?.nextNight || null;
  const chips = [
    { key: 'everyone', label: 'Everyone' },
    { key: 'new', label: 'New' },
    { key: 'met', label: 'Been to a night with you' },
    next ? { key: 'going', label: `Going to ${nightName(next.title)}` } : null
  ].filter(Boolean);

  const sentence = !club
    ? ' '
    : club.total
      ? metCount
        ? `${club.total} members. You’ve met ${metCount} of them.`
        : `${club.total} members. You’ll meet them at the nights.`
      : metCount
        ? `You’ve met ${plural(metCount, 'gent', 'gents')} so far.`
        : 'Your first night is where it starts.';

  const empty = search
    ? `No one matches “${search}”. Try a first name or an Instagram username.`
    : filter === 'met'
      ? 'Once you’ve been to a night, the gents you met will be here.'
      : filter === 'new'
        ? 'No one has joined in the last month.'
        : filter === 'going'
          ? `No one else is going to ${nightName(next?.title)} yet.`
          : 'No members to show yet.';

  const shown = page?.members || [];

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Members',
          ...(overTabs ? searchPageOptions : null),
          headerSearchBarOptions: overTabs ? undefined : {
            placeholder: 'Search by name or Instagram',
            ref: searchBar,
            onChangeText: (e) => setQuery(e.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
            // The iOS 26 search's close button empties the field without
            // telling us, so closing counts as clearing (F3).
            onClose: () => setQuery(''),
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
      {overTabs ? (
        <SearchField
          label="Search members"
          placeholder="Search by name or Instagram"
          inputRef={searchBar}
          value={query}
          onChangeText={setQuery}
          gutter={space.gutter}
          maxWidth={WALL_WIDTH}
        />
      ) : null}
      <FlatList
        key={columns}
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.content, { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right }]}
        data={shown}
        numColumns={columns}
        keyExtractor={(m) => m.id}
        columnWrapperStyle={{ gap: GAP_X }}
        onEndReached={more}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={
          <View style={styles.header}>
            {search ? null : (
              <>
                <NightSentence size={width >= 600 ? 56 : 40}>{sentence}</NightSentence>
                <Text style={styles.sub}>
                  {metCount ? 'A gold dot means you’ve been to a night together.' : 'Come to a night: the gents you meet there get a gold dot by their name.'}
                </Text>
              </>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
              {chips.map((chip) => (
                <Chip
                  key={chip.key}
                  label={chip.label}
                  tone={filter === chip.key ? 'gold' : 'default'}
                  accessibilityLabel={`${chip.label}${filter === chip.key ? ', selected' : ''}`}
                  onPress={() => {
                    if (chip.key === filter) return;
                    setPage(null);
                    setFilter(chip.key);
                  }}
                />
              ))}
            </ScrollView>
            {search && page && !loading ? (
              <View style={styles.matchRow}>
                <Text style={[styles.sub, styles.matchText]} accessibilityLiveRegion="polite">
                  {page.total ? `${plural(page.total, 'member matches', 'members match')} “${search}”.` : `No one matches “${search}”.`}
                </Text>
                {/* Always a way back to everyone, whatever the search bar did (F3). */}
                <TextLink title="Show everyone" onPress={clearSearch} />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          // Press and hold for a preview of their profile.
          <PreviewLink href={href(`/member/${item.id}`)}>
            <Portrait member={item} met={item.met} note={item.note} width={tile} />
          </PreviewLink>
        )}
        ListEmptyComponent={
          error && !loading ? (
            <EmptyState symbol="wifi.exclamationmark" title="Can’t load the members" message={error}>
              <Button title="Try again" variant="secondary" onPress={() => load()} />
            </EmptyState>
          ) : loading || !page ? (
            <ActivityIndicator color={colors.gold} style={styles.loading} />
          ) : (
            <Text style={styles.empty}>{empty}</Text>
          )
        }
        ListFooterComponent={
          shown.length && page?.nextCursor ? (
            <View style={styles.footer}>
              {loading ? <ActivityIndicator color={colors.gold} /> : null}
              <Text style={styles.count}>
                {shown.length} of {page.total} shown
              </Text>
            </View>
          ) : null
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  matchRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: space.md },
  matchText: { flexShrink: 1 },
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingTop: space.md, paddingBottom: 80, gap: 26, width: '100%', maxWidth: WALL_WIDTH, alignSelf: 'center' },
  header: { gap: space.sm, marginBottom: space.sm },
  sub: { ...type.callout, color: colors.textMuted },
  chips: { gap: space.sm, paddingVertical: space.sm },
  loading: { marginTop: space.xl },
  empty: { ...type.callout, color: colors.textMuted, textAlign: 'center', marginTop: space.xl },
  footer: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  count: { ...type.subhead, color: colors.textMuted, fontVariant: ['tabular-nums'] }
});
