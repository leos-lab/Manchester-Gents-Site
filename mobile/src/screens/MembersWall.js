import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { useSplit } from '../lib/duo';
import { exploreShelves, listTitle, searchedFilter, SHELF_SIZE, SHELVES } from '../lib/explore';
import { useTabHref } from '../lib/useNightActions';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { PreviewLink } from '../components/PreviewLink';
import { NightBand, NightSentence, Portrait } from '../components/night';
import { colors, space, type, MAX_CONTENT_WIDTH } from '../theme';
import { TextAction as TextLink } from '../components/admin/AdminUI';

const GAP_X = 14;
const SHELF_TILE = 124; // "Joined in November" fits
const WALL_WIDTH = MAX_CONTENT_WIDTH + 244;
const PAGE = 60;
const FILTERS = ['everyone', ...SHELVES];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The members (GET /api/v1/members, 60 at a time): portraits, a gold dot on
// the gents you've been to a night with, and a search by name or Instagram
// that always covers everyone.
//   explore   the Members tab's first screen: a row each for who's going to
//             the next night, gents you've met and new members, then everyone
//             (documentation/mockups/members-page.html, src/lib/explore.js)
//   without   one list, opened by "See all": ?filter=going, met or new
// Always inside a tab: its search is in the header, which leaves a bar behind
// on a screen over the tabs (src/components/SearchField.js).
export function MembersWall({ explore = false }) {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const split = useSplit();
  // A profile opens inside the tab the wall is in (N10).
  const href = useTabHref();
  const [query, setQuery] = useState('');
  const searchBar = useRef(null);
  const clearSearch = () => {
    setQuery('');
    searchBar.current?.clearText?.();
    searchBar.current?.blur();
  };
  const list = !explore && FILTERS.includes(params.filter) ? params.filter : 'everyone';
  const [page, setPage] = useState(null); // { members, total, nextCursor, … } for this list, or the search
  const [shelves, setShelves] = useState(explore ? null : []); // null until they've loaded
  const [club, setClub] = useState(null); // { total, met } from the last load of everyone
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const ticket = useRef(0);

  const q = query.trim().replace(/^@/, '');
  const search = q.length >= 2 ? q : '';
  const filter = searchedFilter(list, search);

  const load = useCallback(
    async ({ cursor = null } = {}) => {
      const mine = cursor ? ticket.current : ++ticket.current;
      setLoading(true);
      try {
        const reply = await api.members({ filter, q: search, cursor, limit: PAGE });
        if (mine !== ticket.current) return;
        setError(null);
        setClub((c) => ({ total: reply.clubTotal ?? c?.total ?? null, met: reply.metCount }));
        setPage((p) => {
          if (!cursor || !p) return { ...reply, search };
          const seen = new Set(p.members.map((m) => m.id));
          return { ...reply, search, members: [...p.members, ...reply.members.filter((m) => !seen.has(m.id))] };
        });
      } catch (e) {
        if (mine === ticket.current) setError(e.message);
      } finally {
        if (mine === ticket.current) setLoading(false);
      }
    },
    [filter, search]
  );

  // The rows. One that can't load is left out; everyone is still underneath.
  const loadShelves = useCallback(async () => {
    if (!explore) return;
    const replies = await Promise.all(SHELVES.map((f) => api.members({ filter: f, limit: SHELF_SIZE }).catch(() => null)));
    // None of them: keep what's there rather than empty the page (offline).
    setShelves((now) => (now && replies.every((r) => !r) ? now : exploreShelves(Object.fromEntries(SHELVES.map((f, i) => [f, replies[i]])))));
  }, [explore]);

  // The tab is made as the app starts, so it waits until it's first opened.
  const [opened, setOpened] = useState(!explore);
  // A new search starts again from the top (a moment after the last key).
  useEffect(() => {
    if (!opened) return undefined;
    const timer = setTimeout(() => load(), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search, opened]);
  useEffect(() => {
    if (opened) loadShelves();
  }, [loadShelves, opened]);

  // Back on the page: refresh what's shown (someone may have said they're coming).
  // Not once they've scrolled past the first page: that would cut the list
  // short and lose their place.
  const refresh = useRef(null);
  refresh.current = () => {
    if (!page || page.members.length <= PAGE) load();
  };
  const loaded = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (loaded.current) {
        refresh.current();
        loadShelves();
      }
      loaded.current = true;
      setOpened(true);
    }, [loadShelves])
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
    ? 'Try a first name or an Instagram username.'
    : list === 'met'
      ? 'Once you’ve been to a night, the gents you met will be here.'
      : list === 'new'
        ? 'No one has joined in the last month.'
        : list === 'going'
          ? 'No one else is going yet.'
          : 'No members to show yet.';

  // The rows and everyone appear together, so the page doesn't jump.
  const ready = Boolean(page && shelves);
  const shown = ready ? page.members : [];

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Members',
          headerSearchBarOptions: {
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
      <FlatList
        key={columns}
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingLeft: space.gutter + insets.left, paddingRight: space.gutter + insets.right }]}
        data={shown}
        numColumns={columns}
        keyExtractor={(m) => m.id}
        columnWrapperStyle={{ gap: GAP_X }}
        onEndReached={more}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={
          <View style={styles.header}>
            {search ? (
              page?.search === search && !loading ? (
                <View style={styles.matchRow}>
                  <Text style={[styles.sub, styles.matchText]} accessibilityLiveRegion="polite">
                    {page.total ? `${plural(page.total, 'member matches', 'members match')} “${search}”.` : `No one matches “${search}”.`}
                  </Text>
                  {/* Always a way back, whatever the search bar did (F3). */}
                  <TextLink title="Clear search" onPress={clearSearch} />
                </View>
              ) : null
            ) : explore ? (
              <>
                <NightSentence size={width >= 600 ? 56 : 40}>{sentence}</NightSentence>
                <Text style={styles.sub}>
                  {metCount ? 'A gold dot means you’ve been to a night together.' : 'Come to a night: the gents you meet there get a gold dot by their name.'}
                </Text>
                {ready ? (
                  <View style={styles.shelves}>
                    {shelves.map((shelf) => (
                      <NightBand
                        key={shelf.filter}
                        title={shelf.title}
                        action="See all"
                        actionLabel={`See all: ${shelf.title}`}
                        onAction={() => router.push(`/members/list?filter=${shelf.filter}`)}
                      >
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelfBleed} contentContainerStyle={styles.shelf}>
                          {shelf.members.map((m) => (
                            <PreviewLink key={m.id} href={href(`/member/${m.id}`)}>
                              <Portrait member={m} met={m.met} note={m.note} width={SHELF_TILE} />
                            </PreviewLink>
                          ))}
                        </ScrollView>
                      </NightBand>
                    ))}
                    {shown.length ? (
                      <Text style={[styles.heading, styles.first]} accessibilityRole="header">
                        Everyone
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : page ? (
              <>
                <Text style={[styles.heading, styles.first]} accessibilityRole="header">
                  {listTitle(list, page.nextNight)}
                </Text>
                {page.total ? <Text style={styles.sub}>{plural(page.total, 'member', 'members')}</Text> : null}
              </>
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
              <Button
                title="Try again"
                variant="secondary"
                onPress={() => {
                  load();
                  loadShelves();
                }}
              />
            </EmptyState>
          ) : loading || !ready ? (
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
  shelves: { gap: space.xl, marginTop: space.lg },
  // By their feet: names line up beside a square tile without a photo.
  shelf: { gap: GAP_X, paddingHorizontal: space.gutter, alignItems: 'flex-end' },
  // Rows run to the edges of the page, past its side padding.
  shelfBleed: { marginHorizontal: -space.gutter },
  heading: { ...type.title2, color: colors.text, marginTop: space.lg },
  first: { marginTop: 0 },
  loading: { marginTop: space.xl },
  empty: { ...type.callout, color: colors.textMuted, textAlign: 'center', marginTop: space.xl },
  footer: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  count: { ...type.subhead, color: colors.textMuted, fontVariant: ['tabular-nums'] }
});
