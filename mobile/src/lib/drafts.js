import { EMPTY_DRAFT } from './mentions';

// Unsent messages per chat ({ text, mentions }, see mentions.js), kept in
// memory so a message being written survives the chat moving between the
// pushed screen and the iPhone Duo's detail pane (folding/unfolding).
// Cleared on sign-out.
const drafts = new Map();

export const getDraft = (key) => drafts.get(key) || EMPTY_DRAFT;

export function setDraft(key, draft) {
  if (draft.text) drafts.set(key, draft);
  else drafts.delete(key);
}

// Whether any chat has unsent text (an urgent update waits until there's none).
export const hasDrafts = () => drafts.size > 0;

export function clearDrafts() {
  drafts.clear();
}
