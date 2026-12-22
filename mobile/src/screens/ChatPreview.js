import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { MessageBubble } from '../components/MessageBubble';
import { PaneHeader } from '../components/PaneHeader';
import { useChat } from '../context/ChatContext';
import { roomTitle } from '../lib/chatNames';
import { previewMessages, previewSize } from '../lib/chatPreview';
import { chatRows } from '../lib/chatRows';
import { colors, space, type } from '../theme';

// A look at a chat from the Chats list (press and hold, iOS): its name and
// latest messages, the newest at the foot. No message box, as nothing can be
// typed here, and nothing is marked read (src/lib/chatPreview.js).
export function ChatPreview({ roomId }) {
  const { client, rooms } = useChat();
  const size = previewSize(useWindowDimensions());
  const room = rooms.find((r) => r.id === roomId);
  const [messages, setMessages] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!client || !roomId) return undefined;
    let cancelled = false;
    previewMessages(client, roomId)
      .then((latest) => !cancelled && setMessages(latest))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [client, roomId]);

  return (
    <View style={[styles.screen, size]}>
      <PaneHeader title={roomTitle(room)} />
      {messages ? (
        // Newest first and drawn from the foot up, so the latest always show,
        // whatever the photos and cards above them turn out to measure.
        <View style={styles.messages}>
          {chatRows(messages).map((row) =>
            row.type === 'day' ? (
              <Text key={row.key} style={styles.day}>
                {row.label}
              </Text>
            ) : (
              <View key={row.key} style={styles.message}>
                <MessageBubble
                  message={row.message}
                  myId={client?.user?.id}
                  mine={row.message.sender?.id === client?.user?.id}
                  showSender={row.showSender}
                  showName={room?.kind !== 'DIRECT'}
                  showTime={row.showTime}
                />
              </View>
            )
          )}
        </View>
      ) : (
        <View style={styles.center}>{failed ? <Text style={styles.day}>Couldn’t load the messages</Text> : <ActivityIndicator color={colors.gold} />}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.navy, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  messages: { flex: 1, flexDirection: 'column-reverse', overflow: 'hidden', paddingBottom: space.md },
  message: { flexShrink: 0 },
  day: { ...type.caption, color: colors.textFaint, fontWeight: '600', textAlign: 'center', marginVertical: space.md, flexShrink: 0 }
});
