import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from '../src/lib/alert';
import { useChat } from '../src/context/ChatContext';
import { useAuth } from '../src/context/AuthContext';
import { useSheetPadding } from '../src/lib/layout';
import { groupReactions, reactionError } from '../src/lib/reactions';
import { Avatar } from '../src/components/Avatar';
import { EmptyState } from '../src/components/EmptyState';
import { ListGroup, ListRow } from '../src/components/ListGroup';
import { SheetCancel } from '../src/components/SheetCancel';
import { colors, space, type } from '../src/theme';

// Message info: what's known about one message, in sections. Opened as
// /message-info?messageId=…[&section=reactions], a sheet on iOS and a modal
// on Android; `section` scrolls to that section once it has loaded.
//
// Sections so far: reactions (who reacted with what). Read receipts
// (Task 12) add theirs to SECTIONS: each is { key, load, Component }, where
// `load(client, messageId)` fetches its part (run together on open and on
// refresh) and Component gets { data, messageId, refresh, myId }.
const SECTIONS = [
  {
    key: 'reactions',
    load: (client, messageId) => client.reactions(messageId),
    Component: ReactionsSection
  }
];

export default function MessageInfo() {
  const { messageId, section } = useLocalSearchParams();
  const { client } = useChat();
  const { user } = useAuth();
  const myId = client?.user?.id || user?.id;
  const padding = useSheetPadding(space.lg);
  const [data, setData] = useState(null); // { [section key]: its data }
  const [error, setError] = useState(null);
  const scrollRef = useRef(null);
  const offsets = useRef({});
  const scrolled = useRef(false);

  const refresh = useCallback(async () => {
    if (!client || !messageId) return;
    try {
      const parts = await Promise.all(SECTIONS.map((s) => s.load(client, messageId)));
      setData(Object.fromEntries(SECTIONS.map((s, i) => [s.key, parts[i]])));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [client, messageId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live: someone reacts (or takes one off) while this is open.
  useEffect(() => {
    if (!client) return undefined;
    return client.on('reaction', (event) => event.messageId === messageId && refresh());
  }, [client, messageId, refresh]);

  const onSectionLayout = (key, y) => {
    offsets.current[key] = y;
    if (scrolled.current || key !== section || SECTIONS[0].key === key) return;
    scrolled.current = true;
    scrollRef.current?.scrollTo({ y, animated: false });
  };

  return (
    <>
      <SheetCancel label="Done" />
      {error ? (
        <View style={styles.screen}>
          <EmptyState
            symbol="exclamationmark.triangle"
            title={error.code === 'not_found' ? 'Couldn’t find that message' : 'Couldn’t load message info'}
            message={error.code === 'not_found' ? undefined : reactionError(error)}
          />
        </View>
      ) : !data ? (
        <View style={[styles.screen, styles.center]}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : (
        <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={[styles.content, padding]}>
          {SECTIONS.map(({ key, Component }) => (
            <View key={key} onLayout={(e) => onSectionLayout(key, e.nativeEvent.layout.y)}>
              <Component data={data[key]} messageId={messageId} refresh={refresh} myId={myId} />
            </View>
          ))}
        </ScrollView>
      )}
    </>
  );
}

// Who reacted with what, one group per emoji: yours first, with "Tap to
// remove", then the most used. Each row is the member's photo and name.
function ReactionsSection({ data, messageId, refresh, myId }) {
  const { client } = useChat();
  const router = useRouter();
  const [removed, setRemoved] = useState(false);
  const people = removed ? (data || []).filter((p) => p.user?.id !== myId) : data || [];
  const groups = groupReactions(people, myId);
  useEffect(() => setRemoved(false), [data]);

  // Through the open chat, so the bubble's pill changes at once (and is put
  // back, with an alert, if the server says no); with none, from here.
  const remove = () => {
    setRemoved(true);
    const pick = { messageId, emoji: null, handled: false };
    client?.emit('react_pick', pick);
    if (!pick.handled) {
      client
        ?.react(messageId, null)
        .then(refresh)
        .catch((error) => {
          setRemoved(false);
          Alert.alert('Couldn’t remove your reaction', reactionError(error));
        });
    }
    // The last reaction gone: nothing left to show.
    if (people.length <= 1) router.back();
  };

  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        Reactions
      </Text>
      {groups.length ? (
        groups.map((group) => (
          <ListGroup key={group.emoji} title={`${group.emoji} ${group.people.length}`}>
            {group.people.map((person) => {
              const mine = person.user?.id === myId;
              return (
                <ListRow
                  key={person.user?.id}
                  left={<Avatar name={person.user?.name} uri={person.user?.photoUrl} size={36} />}
                  title={mine ? `${person.user?.name || 'You'} (you)` : person.user?.name || 'Former member'}
                  subtitle={mine ? 'Tap to remove' : undefined}
                  onPress={mine ? remove : undefined}
                  chevron={false}
                  accessibilityLabel={mine ? `Your reaction, ${group.emoji}. Tap to remove` : undefined}
                />
              );
            })}
          </ListGroup>
        ))
      ) : (
        <Text style={styles.empty}>No reactions yet.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingTop: space.lg, gap: space.xl },
  section: { gap: space.lg },
  heading: { ...type.title3, color: colors.text },
  empty: { ...type.callout, color: colors.textMuted }
});
