import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../src/lib/api';
import { Avatar } from '../src/components/Avatar';
import { Icon } from '../src/components/Icon';
import { SheetCancel } from '../src/components/SheetCancel';
import { colors, radius, space, type } from '../src/theme';
import { useSheetPadding } from '../src/lib/layout';
import { useKeyboardDone } from '../src/components/KeyboardDone';
import { TextInput } from '../src/components/TextInput';
import { plainError } from '../src/lib/plainError';

// Find any member to message.
export default function NewMessage() {
  const keyboard = useKeyboardDone();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const latest = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.replace(/^@/, '').length < 2) {
      setResults([]);
      return undefined;
    }
    const ticket = ++latest.current;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .searchMembers(q)
        .then(({ members }) => ticket === latest.current && (setResults(members), setError(null)))
        .catch((e) => ticket === latest.current && setError(plainError(e)))
        .finally(() => ticket === latest.current && setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const open = (member) => {
    router.back();
    // In the Chats tab, as from its list: the tab bar stays, and on an
    // unfolded iPhone Duo it goes beside the list (`pane`).
    router.push({ pathname: '/chats/chat/[roomId]', params: { roomId: 'new', userId: member.id, pane: 'chats' } });
  };

  const gutter = useSheetPadding(space.lg);

  // One list with the search field as its header, so results always sit
  // below it (in a form sheet a separate list could be laid over the field).
  return (
    <>
    <SheetCancel />
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, gutter]}
      contentInsetAdjustmentBehavior="never"
      data={results}
      keyExtractor={(m) => m.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        <View style={styles.header}>
          <TextInput
              {...keyboard.inputProps}
            style={styles.search}
            placeholder="Search by name or @instagram"
            placeholderTextColor={colors.textFaint}
            value={query}
            onChangeText={setQuery}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            accessibilityLabel="Search members"
          />
            {keyboard.bar}
          <Pressable
            onPress={() => {
              router.back();
              router.push('/new-group');
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <View style={styles.groupIcon}>
              <Icon name="person.2.fill" size={20} color={colors.navy} />
            </View>
            <Text style={styles.name}>New group</Text>
          </Pressable>
          {loading ? <ActivityIndicator color={colors.gold} style={styles.spinner} /> : null}
          {error ? <Text style={styles.hint}>{error}</Text> : null}
        </View>
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => open(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="button">
          <Avatar name={item.name} uri={item.avatarUrl} size={44} />
          <View style={styles.text}>
            <Text style={styles.name}>{item.name}</Text>
            {item.instagram ? <Text style={styles.handle}>@{item.instagram.handle}</Text> : null}
          </View>
        </Pressable>
      )}
      ListEmptyComponent={
        !loading && query.trim().length >= 2 && !error ? <Text style={styles.hint}>No members found.</Text> : null
      }
    />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingVertical: space.lg, gap: space.xs },
  header: { gap: space.md, marginBottom: space.sm },
  search: { ...type.callout, backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, paddingHorizontal: space.lg, paddingVertical: space.md },
  spinner: { marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderCurve: 'continuous' },
  pressed: { backgroundColor: colors.cardPressed },
  text: { flex: 1 },
  name: { ...type.callout, color: colors.text, fontWeight: '600' },
  handle: { ...type.subhead, color: colors.textMuted },
  hint: { color: colors.textMuted, textAlign: 'center', marginTop: space.lg },
  groupIcon: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }
});
