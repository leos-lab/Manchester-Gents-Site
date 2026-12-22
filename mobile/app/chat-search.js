import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { useChat } from '../src/context/ChatContext';
import { askJump } from '../src/lib/chatJump';
import { ChatSearch, countLine, senderName, snippetParts } from '../src/lib/chatSearch';
import { messageTime } from '../src/lib/format';
import { useGutter } from '../src/lib/layout';
import { Avatar } from '../src/components/Avatar';
import { Button } from '../src/components/Button';
import { EmptyState } from '../src/components/EmptyState';
import { Icon } from '../src/components/Icon';
import { colors, MAX_CONTENT_WIDTH, ripple, space, type } from '../src/theme';

// Search inside one chat, from its menu or chat info (`from=info`). Opened as
// /chat-search?roomId=…&kind=…, over the chat, which is out of sight
// meanwhile, so nothing is marked read. Picking a result goes back to the
// chat at that message (src/lib/chatJump.js).
export default function ChatSearchScreen() {
  const { roomId, kind, from } = useLocalSearchParams();
  const router = useRouter();
  const navigation = useNavigation();
  const gutter = useGutter(space.lg);
  const { client } = useChat();
  const { user } = useAuth();
  const myId = client?.user?.id || user?.id;
  const clientRef = useRef(client);
  clientRef.current = client;
  const [search] = useState(
    () =>
      new ChatSearch({
        ask: async (q, before) => {
          if (!clientRef.current) throw Object.assign(new Error('Not connected.'), { code: 'disconnected' });
          return clientRef.current.search(roomId, q, before);
        }
      })
  );
  const { q, status, results, foundFor, more, loadingMore, error } = useSyncExternalStore(search.subscribe, search.getState);
  useEffect(() => () => search.stop(), [search]);
  useEffect(() => client?.on('ready', () => search.online()), [client, search]);

  // Ready to type: Android focuses the field itself (autoFocus), iOS once the
  // screen has slid in.
  const searchBar = useRef(null);
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios') return undefined;
    let focused = false;
    return navigation.addListener('transitionEnd', (event) => {
      if (focused || event.data?.closing) return;
      focused = true;
      searchBar.current?.focus();
    });
  }, [navigation]);

  // A screen reader hears how many were found, after what it was saying.
  useEffect(() => {
    if (status === 'done' && foundFor) AccessibilityInfo.announceForAccessibilityWithOptions(countLine(search.getState()), { queue: true });
  }, [status, foundFor, search]);

  const open = (message) => {
    Keyboard.dismiss();
    askJump({ roomId, messageId: message.id });
    router.dismiss(from === 'info' ? 2 : 1);
  };

  let empty = null;
  if (error && !results.length) {
    empty = (
      <EmptyState symbol={error.offline ? 'wifi.exclamationmark' : 'exclamationmark.triangle'} title={error.title} message={error.message}>
        {error.offline ? null : <Button title="Try again" variant="secondary" onPress={() => search.retry()} />}
      </EmptyState>
    );
  } else if (status === 'loading') {
    empty = <ActivityIndicator color={colors.gold} style={styles.loading} accessibilityLabel="Searching" />;
  } else if (status === 'done') {
    // Search starts where they joined, though they can scroll back further.
    const since = kind && kind !== 'DIRECT' ? ' Messages from before you joined aren’t searched.' : '';
    empty = <EmptyState symbol="magnifyingglass" title="No messages found" message={`Nothing here matches “${foundFor}”.${since}`} />;
  } else {
    empty = <EmptyState symbol="magnifyingglass" title="Search this chat" message="Type at least two characters of a message." />;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Search',
          // As the members wall's (app/members.js).
          headerSearchBarOptions: {
            placeholder: 'Search messages',
            ref: searchBar,
            autoFocus: true,
            onChangeText: (e) => search.type(e.nativeEvent.text),
            onCancelButtonPress: () => search.type(''),
            onClose: () => search.type(''),
            barTintColor: colors.card,
            hideWhenScrolling: false,
            placement: 'stacked',
            tintColor: colors.gold,
            textColor: colors.text,
            headerIconColor: colors.textMuted,
            autoCapitalize: 'none'
          }
        }}
      />
      <FlatList
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        data={q ? results : []}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Result message={item} words={foundFor} myId={myId} gutter={gutter} onPress={() => open(item)} />}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={empty}
        onEndReached={() => search.loadMore()}
        onEndReachedThreshold={0.6}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.gold} style={styles.more} />
          ) : results.length && more && error ? (
            <View style={styles.more}>
              <Text style={styles.moreError}>{error.offline ? error.title : 'Couldn’t load more.'}</Text>
              <Button title="Try again" variant="ghost" onPress={() => search.retry()} />
            </View>
          ) : null
        }
      />
    </>
  );
}

const Separator = () => <View style={styles.separator} />;

// Who, when, and the words around the match (gold and bold, so it doesn't
// rest on colour alone).
function Result({ message, words, myId, gutter, onPress }) {
  const name = senderName(message, myId);
  const when = messageTime(message.createdAt);
  const parts = snippetParts(message.body, words);
  return (
    <Pressable
      onPress={onPress}
      android_ripple={ripple}
      style={({ pressed }) => [styles.row, gutter, pressed && process.env.EXPO_OS === 'ios' && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${when}. ${message.photo ? 'Photo. ' : ''}${parts.map((p) => p.text).join('')}`}
      accessibilityHint="Opens the chat at this message"
    >
      <Avatar name={message.sender?.name} uri={message.sender?.photoUrl} size={40} />
      <View style={styles.words}>
        <View style={styles.top}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.when}>{when}</Text>
        </View>
        <View style={styles.snippetRow}>
          {message.photo ? <Icon name="camera" size={14} color={colors.textMuted} style={styles.photo} /> : null}
          <Text style={styles.snippet} numberOfLines={2}>
            {parts.map((part, i) => (
              <Text key={i} style={part.hit ? styles.hit : null}>
                {part.text}
              </Text>
            ))}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingVertical: space.sm },
  loading: { marginTop: space.xxl },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, minHeight: 64 },
  pressed: { backgroundColor: colors.cardPressed },
  words: { flex: 1, gap: space.xxs },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  name: { ...type.headline, color: colors.text, flex: 1 },
  when: { ...type.footnote, color: colors.textMuted },
  snippetRow: { flexDirection: 'row', gap: 6 },
  photo: { marginTop: 3 },
  snippet: { ...type.subhead, color: colors.textMuted, flex: 1 },
  hit: { color: colors.gold, fontWeight: '700' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairlineFaint },
  more: { marginVertical: space.lg, alignItems: 'center', gap: space.sm },
  moreError: { ...type.footnote, color: colors.textMuted }
});
