import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/lib/api';
import { useAuth } from '../src/context/AuthContext';
import { loadEvenings } from '../src/lib/evenings';
import { nightsCount } from '../src/lib/eveningsTally';
import { memberSince } from '../src/lib/format';
import { NightSentence, Portrait } from '../src/components/night';
import { colors, space, MAX_CONTENT_WIDTH } from '../src/theme';

const GAP_X = 14;
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

// The members wall: portraits of the gents you've met (a gold dot means
// you've been to a night together), and a search for everyone else. The app
// API has no members directory yet, so the wall starts from the gents you've
// met and search finds the rest.
export default function Members() {
  const router = useRouter();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [evenings, setEvenings] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (user?.id) loadEvenings(user.id).then(setEvenings).catch(() => setEvenings({ nights: [], gentsMet: [] }));
    }, [user?.id])
  );

  // Search as you type (two letters or more), a moment after the last key.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .searchMembers(q)
        .then(({ members }) => setResults(members))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const metById = new Map((evenings?.gentsMet || []).map((g) => [g.member.id, g]));
  const searchingNow = results !== null;
  const people = searchingNow
    ? results.map((m) => ({ member: m, nights: metById.get(m.id)?.nights || 0 }))
    : (evenings?.gentsMet || []).map((g) => ({ member: g.member, nights: g.nights }));
  const inner = Math.min(width - insets.left - insets.right, MAX_CONTENT_WIDTH + 200) - 44;
  const columns = inner >= 900 ? 6 : inner >= 640 ? 5 : inner >= 420 ? 4 : 3;
  const tile = Math.floor((inner - GAP_X * (columns - 1)) / columns);
  const metCount = evenings?.gentsMet.length || 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Members',
          headerSearchBarOptions: {
            placeholder: 'Search by name or Instagram',
            onChangeText: (e) => setQuery(e.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
            hideWhenScrolling: false,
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
        contentContainerStyle={[styles.content, { paddingLeft: 22 + insets.left, paddingRight: 22 + insets.right }]}
        data={people}
        numColumns={columns}
        keyExtractor={(p) => p.member.id}
        columnWrapperStyle={{ gap: GAP_X }}
        ListHeaderComponent={
          searchingNow ? null : (
            <View style={styles.header}>
              <NightSentence size={width >= 600 ? 56 : 40}>
                {!evenings
                  ? ' '
                  : metCount
                    ? `You’ve met ${NUMBER_WORDS[metCount] || metCount} ${metCount === 1 ? 'gent' : 'gents'} so far.`
                    : 'Your first night is where it starts.'}
              </NightSentence>
              <Text style={styles.sub}>
                {metCount
                  ? 'A gold dot means you’ve been to a night together. Search by name to find everyone else.'
                  : 'Everyone you meet at a night will be here. Search by name to find any member.'}
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Portrait
            member={item.member}
            met={item.nights > 0}
            note={
              item.nights
                ? nightsCount(item.nights)
                : item.member.memberSince
                  ? `Joined in ${memberSince(item.member.memberSince)}`
                  : null
            }
            width={tile}
            onPress={() => router.push(`/member/${item.member.id}`)}
          />
        )}
        ListEmptyComponent={
          searching || (!evenings && !searchingNow) ? (
            <ActivityIndicator color={colors.gold} style={styles.loading} />
          ) : searchingNow ? (
            <Text style={styles.empty}>No members match “{query.trim()}”.</Text>
          ) : null
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingTop: space.md, paddingBottom: 80, gap: 26, width: '100%', maxWidth: MAX_CONTENT_WIDTH + 244, alignSelf: 'center' },
  header: { gap: space.sm, marginBottom: space.sm },
  sub: { color: colors.textMuted, fontSize: 16, lineHeight: 23 },
  loading: { marginTop: space.xl },
  empty: { color: colors.textMuted, fontSize: 16, textAlign: 'center', marginTop: space.xl }
});
