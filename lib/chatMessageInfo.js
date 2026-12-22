// Message info's request (components/chat/MessageInfoPanel.js), apart from
// React so it can be tested in Node (test/chatMessageInfo.test.mjs).
//
// Your own message: one `message_info` request (who has read it, who hasn't
// yet, the reactions). Someone else's message: the reactions only. If the
// server says it isn't yours after all (`forbidden`), or is an older chat
// server without message info (`unknown_type`), the reactions alone.
const REACTIONS_INSTEAD = new Set(['forbidden', 'unknown_type']);

export async function loadMessageInfo(client, messageId, mine) {
  if (mine) {
    try {
      return await client.messageInfo(messageId);
    } catch (error) {
      if (!REACTIONS_INSTEAD.has(error?.code)) throw error;
    }
  }
  return { messageId, readBy: null, notYet: null, reactions: await client.reactions(messageId) };
}
