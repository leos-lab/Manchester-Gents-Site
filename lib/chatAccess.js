import prisma from './prisma';

// Who can read a chat room. Mirrors chat-server/src/store.js getAccess:
// - DIRECT and GROUP: only the room's members (site admins included: being an
//   admin doesn't let you read other people's DMs or groups).
// - COMMUNITY: every member except placeholders.
// - EVENT: site admins, and the members going when the night's chat is on.
export async function canReadRoom(user, roomId) {
  if (!user?.id || !roomId) return false;
  const room = await prisma.chatRoom.findUnique({
    where: { id: roomId },
    select: { kind: true, eventId: true, event: { select: { chatEnabled: true } } }
  });
  if (!room) return false;

  if (room.kind === 'DIRECT' || room.kind === 'GROUP') {
    return Boolean(await prisma.chatRoomMember.findUnique({ where: { roomId_userId: { roomId, userId: user.id } }, select: { userId: true } }));
  }

  if (room.kind === 'COMMUNITY') {
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { isPlaceholder: true } });
    return Boolean(account && !account.isPlaceholder);
  }

  if (room.kind === 'EVENT') {
    if (user.role === 'ADMIN') return true;
    if (!room.eventId || !room.event?.chatEnabled) return false;
    const signup = await prisma.eventSignup.findUnique({
      where: { eventId_userId: { eventId: room.eventId, userId: user.id } },
      select: { status: true }
    });
    return signup?.status === 'CONFIRMED';
  }

  return false;
}
