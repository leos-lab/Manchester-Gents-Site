import { useRef } from 'react';
import { useIsPreview, useLocalSearchParams } from 'expo-router';
import { ChatRoom } from '../../src/screens/ChatRoom';
import { ChatPreview } from '../../src/screens/ChatPreview';
import { ScreenInsets } from '../../src/components/ScreenInsets';
import { CollapsingPlaceholder, useCollapseIntoSplit } from '../../src/lib/duo';

// Opened as /chat/<roomId>, /chat/new?eventId=<id> for an event's chat, or
// /chat/new?userId=<id> for a DM. The Chats tab adds pane=chats: unfolding
// an iPhone Duo then moves the chat back beside the list (src/lib/duo.js).
// Opened inside a tab (app/(tabs)/<tab>/chat/[roomId].js) the tab bar stays,
// so the screen measures its own insets (ScreenInsets): the composer then
// sits above the tab bar, or beside the folded Duo's side rail.
//
// Pressing and holding a chat in the list draws this screen too, as the
// preview (iOS). That's a look, not opening the chat: it gets a screen of its
// own that joins nothing and can't mark it read (src/screens/ChatPreview.js).
// Expo Router also gets the real screen ready behind it, in case the preview
// is tapped: that one waits until it's in front to join (ChatRoom).
export default function ChatRoomScreen() {
  const params = useLocalSearchParams();
  return useIsPreview() ? <ChatPreview roomId={params.roomId} /> : <OpenChat params={params} />;
}

function OpenChat({ params }) {
  // A new chat with someone is known by them until it's listed.
  const selection = params.userId ? { roomId: params.roomId, userId: params.userId } : { roomId: params.roomId };
  const collapsing = useCollapseIntoSplit({ pane: params.pane, selection, forget: true });
  // Its place goes with it (src/lib/chatPlace.js).
  const moving = useRef(false);
  moving.current = collapsing;
  // Unfolding: it's moving into the pane beside the list, so draw nothing here.
  if (collapsing) return <CollapsingPlaceholder />;
  return (
    <ScreenInsets>
      <ChatRoom params={params} moving={moving} />
    </ScreenInsets>
  );
}
