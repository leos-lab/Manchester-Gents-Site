import { useLocalSearchParams } from 'expo-router';
import { ChatRoom } from '../../src/screens/ChatRoom';
import { ScreenInsets } from '../../src/components/ScreenInsets';
import { CollapsingPlaceholder, useCollapseIntoSplit } from '../../src/lib/duo';

// Opened as /chat/<roomId>, /chat/new?eventId=<id> for an event's chat, or
// /chat/new?userId=<id> for a DM. The Chats list adds pane=chats: unfolding
// an iPhone Duo then moves the chat back beside the list (src/lib/duo.js).
// Opened inside a tab (app/(tabs)/<tab>/chat/[roomId].js) the tab bar stays,
// so the screen measures its own insets (ScreenInsets): the composer then
// sits above the tab bar, or beside the folded Duo's side rail.
export default function ChatRoomScreen() {
  const params = useLocalSearchParams();
  const collapsing = useCollapseIntoSplit({ pane: params.pane, selection: { roomId: params.roomId } });
  // Unfolding: it's moving into the pane beside the list, so draw nothing here.
  if (collapsing) return <CollapsingPlaceholder />;
  return (
    <ScreenInsets>
      <ChatRoom params={params} />
    </ScreenInsets>
  );
}
