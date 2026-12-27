import { SEEN_BY_MEMBERS } from './under18.js';

// Is a member on the app yet? They've come in to the new app or website:
// finished or skipped the welcome story, or read a chat. Until then nobody can
// message them or add them to a group, and the community chat leaves them out.
// The chat server decides (ON_APP in chat-server/src/store.js, the same rule);
// this is for the buttons and the people pickers.
export const ON_APP_WHERE = {
  ...SEEN_BY_MEMBERS,
  OR: [{ whatsNewSeenAt: { not: null } }, { chatRooms: { some: { lastReadAt: { not: null } } } }]
};

export async function isOnApp(db, userId) {
  return Boolean(await db.user.findFirst({ where: { id: userId, ...ON_APP_WHERE }, select: { id: true } }));
}

export const notOnAppLine = (name) => `${name} isn’t on the new app or website yet, so you can’t message them.`;
