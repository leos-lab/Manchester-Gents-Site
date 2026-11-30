import { useLocalSearchParams } from 'expo-router';
import { ChatRoom } from '../../src/screens/ChatRoom';
import { useCollapseIntoSplit } from '../../src/lib/duo';

// Opened as /chat/<roomId>, /chat/new?eventId=<id> for an event's chat, or
// /chat/new?userId=<id> for a DM. The Chats list adds pane=chats: unfolding
// an iPhone Duo then moves the chat back beside the list (src/lib/duo.js).
export default function ChatRoomScreen() {
  const params = useLocalSearchParams();
  useCollapseIntoSplit({ pane: params.pane, selection: { roomId: params.roomId } });
  return <ChatRoom params={params} />;
}
