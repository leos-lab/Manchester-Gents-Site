import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from '../src/lib/alert';
import { useChat } from '../src/context/ChatContext';
import { useAuth } from '../src/context/AuthContext';
import { useSheetPadding } from '../src/lib/layout';
import { groupReactions, infoRefresher, reactionError } from '../src/lib/reactions';
import { readAtLabel } from '../src/lib/receipts';
import { Avatar } from '../src/components/Avatar';
import { EmptyState } from '../src/components/EmptyState';
import { ListGroup, ListRow } from '../src/components/ListGroup';
import { SheetCancel } from '../src/components/SheetCancel';
import { colors, space, type } from '../src/theme';

// Message info: what's known about one message, in sections. Opened as
// /message-info?messageId=…&roomId=…&kind=…[&mine=1][&receipts=1][&section=reactions],
// a sheet on iOS and a modal on Android, from the read receipt under your
// latest message, Info in your message's menu, or a reaction pill (scrolled
// to the reactions). `section` scrolls to that section once it has loaded.
//
// Your own message: one `message_info` request gives who has read it (with
// when, newest first), who hasn't yet (groups and event chats; null in the
// community chat, so not shown) and the reactions. The read lists show only
// when receipts apply to the message (`receipts=1`: after the launch, not a
// blocked DM) and your receipts are on. Someone else's message: the
// reactions only (the server refuses `message_info` for it).
//
// Each section is { key, show(info, context), Component }; Component gets
// { info, messageId, refresh, myId, context }.
const SECTIONS = [
  { key: 'readBy', show: (info, ctx) => ctx.receipts && Boolean(info.readBy), Component: ReadBySection },
  { key: 'notYet', show: (info, ctx) => ctx.receipts && Boolean(info.notYet?.length), Component: NotYetSection },
  { key: 'reactions', show: () => true, Component: ReactionsSection }
];

// One request for everything shown. If the server says it isn't yours after
// all (`forbidden`), the reactions alone.
const load = async (client, messageId, mine) => {
  if (mine) {
    try {
      return await client.messageInfo(messageId);
    } catch (error) {
      if (error?.code !== 'forbidden') throw error;
    }
  }
  return { messageId, readBy: null, notYet: null, reactions: await client.reactions(messageId) };
};

const personKey = (person, i) => person.user?.id ?? `former-${i}`;

export default function MessageInfo() {
  const { messageId, roomId, kind, mine: mineParam, receipts: receiptsParam, section } = useLocalSearchParams();
  const { client, user: chatUser } = useChat();
  const { user } = useAuth();
  const myId = client?.user?.id || user?.id;
  const mine = mineParam === '1';
  // Switched off while this is open (here or on another device): the read
  // lists go.
  const context = { receipts: mine && receiptsParam === '1' && chatUser?.readReceipts !== false, kind };
  const padding = useSheetPadding(space.lg);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const scrollRef = useRef(null);
  const scrolled = useRef(false);

  const refresh = useCallback(async () => {
    if (!client || !messageId) return null;
    try {
      const next = await load(client, messageId, mine);
      setInfo(next);
      setError(null);
      return next;
    } catch (e) {
      setError(e);
      return null;
    }
  }, [client, messageId, mine]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live: someone reacts (or takes one off), or someone's read moves in this
  // chat, while this is open. They come in bursts, so at most one request
  // every two seconds (src/lib/reactions.js). The chat underneath is out of
  // sight, so it has left the room on the server; this sheet keeps it open
  // there while it shows, for these events.
  useEffect(() => {
    if (!client) return undefined;
    const refresher = infoRefresher(refresh);
    const offs = [
      client.on('reaction', (event) => event.messageId === messageId && refresher.poke()),
      client.on('read_state', (event) => mine && event.roomId === roomId && refresher.poke())
    ];
    let held = false;
    let closed = false;
    if (roomId) {
      client
        .join({ roomId })
        .then(() => (closed ? client.leave(roomId) : (held = true)))
        .catch(() => {});
    }
    return () => {
      closed = true;
      offs.forEach((off) => off());
      refresher.cancel();
      if (held) client.leave(roomId);
    };
  }, [client, messageId, roomId, mine, refresh]);

  const shown = info ? SECTIONS.filter((s) => s.show(info, context)) : [];
  const onSectionLayout = (key, y) => {
    if (scrolled.current || key !== section || shown[0]?.key === key) return;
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
      ) : !info ? (
        <View style={[styles.screen, styles.center]}>
          <ActivityIndicator color={colors.gold} />
        </View>
      ) : (
        <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={[styles.content, padding]}>
          {shown.map(({ key, Component }) => (
            <View key={key} onLayout={(e) => onSectionLayout(key, e.nativeEvent.layout.y)}>
              <Component info={info} messageId={messageId} refresh={refresh} myId={myId} context={context} onlySection={shown.length === 1} />
            </View>
          ))}
        </ScrollView>
      )}
    </>
  );
}

// Who has read it, newest first, with when ("Today, 9.41pm"). "Seen by" in
// the community chat, as the line under the message says.
function ReadBySection({ info, context }) {
  const now = new Date();
  const people = info.readBy || [];
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        {context.kind === 'COMMUNITY' ? 'Seen by' : 'Read by'}
      </Text>
      {people.length ? (
        <ListGroup>
          {people.map((person, i) => (
            <ListRow
              key={personKey(person, i)}
              left={<Avatar name={person.user?.name} uri={person.user?.photoUrl} size={36} />}
              title={person.user?.name || 'Former member'}
              subtitle={readAtLabel(person.at, now)}
              chevron={false}
            />
          ))}
        </ListGroup>
      ) : (
        <Text style={styles.empty}>No one yet.</Text>
      )}
    </View>
  );
}

// Who could read it but hasn't yet (groups and event chats only).
function NotYetSection({ info }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        Not read yet
      </Text>
      <ListGroup>
        {info.notYet.map((person, i) => (
          <ListRow
            key={personKey(person, i)}
            left={<Avatar name={person.user?.name} uri={person.user?.photoUrl} size={36} />}
            title={person.user?.name || 'Former member'}
            chevron={false}
          />
        ))}
      </ListGroup>
    </View>
  );
}

// Who reacted with what, one group per emoji: yours first, with "Tap to
// remove", then the most used. Each row is the member's photo and name.
function ReactionsSection({ info, messageId, refresh, myId, onlySection }) {
  const { client } = useChat();
  const router = useRouter();
  const [removing, setRemoving] = useState(false);
  const people = info.reactions || [];
  const groups = groupReactions(people, myId);

  // Through the open chat, so the bubble's pill changes at once (and is put
  // back, with an alert, if the server says no); with none, from here. Either
  // way this list then asks the server what's true, rather than assuming the
  // reaction went (it may have been refused, or already gone).
  const remove = async () => {
    if (removing) return;
    setRemoving(true);
    const pick = { messageId, emoji: null, handled: false, result: null };
    client?.emit('react_pick', pick);
    try {
      if (!pick.handled) {
        await client?.react(messageId, null).catch((error) => {
          Alert.alert('Couldn’t remove reaction', reactionError(error));
        });
      } else {
        await pick.result;
      }
      const next = await refresh();
      // The last reaction gone, and nothing else to show: close.
      if (onlySection && next && !next.reactions?.length) router.back();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        Reactions
      </Text>
      {groups.length ? (
        groups.map((group) => (
          <ListGroup key={group.emoji} title={`${group.emoji} ${group.people.length}`}>
            {group.people.map((person, i) => {
              const mine = person.user?.id === myId;
              return (
                <ListRow
                  key={personKey(person, i)}
                  left={<Avatar name={person.user?.name} uri={person.user?.photoUrl} size={36} />}
                  title={mine ? `${person.user?.name || 'You'} (you)` : person.user?.name || 'Former member'}
                  subtitle={mine ? (removing ? 'Removing…' : 'Tap to remove') : undefined}
                  onPress={mine && !removing ? remove : undefined}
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
