// Unsent message text per chat, kept in memory so a message being written
// survives the chat moving between the pushed screen and the iPhone Duo's
// detail pane (folding/unfolding). Cleared on sign-out.
const drafts = new Map();

export const getDraft = (key) => drafts.get(key) || '';

export function setDraft(key, text) {
  if (text) drafts.set(key, text);
  else drafts.delete(key);
}

export function clearDrafts() {
  drafts.clear();
}
