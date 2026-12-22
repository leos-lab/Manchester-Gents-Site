import { EMPTY_DRAFT } from './mentions.js';

// What's unsent in each chat, kept in memory so it survives the chat moving
// between the pushed screen and the iPhone Duo's detail pane (folding and
// unfolding), and going back to the list. Cleared on sign-out. Tested in Node
// (test/drafts.test.mjs).

// A message being written: { text, mentions }, see mentions.js.
const drafts = new Map();

export const getDraft = (key) => drafts.get(key) || EMPTY_DRAFT;

export function setDraft(key, draft) {
  if (draft.text) drafts.set(key, draft);
  else drafts.delete(key);
}

// What the message box is doing: replying to or editing a message, { kind:
// 'reply' | 'edit', message }, and the edit's words so far (`edit`, a draft;
// the message being written stays in `drafts` meanwhile).
const modes = new Map();

export function setMode(key, mode) {
  if (!key) return;
  if (!mode) modes.delete(key);
  else modes.set(key, { mode, edit: getEdit(key, mode.message.id) });
}

export function setEdit(key, messageId, edit) {
  const kept = modes.get(key);
  if (kept?.mode.kind === 'edit' && kept.mode.message.id === messageId) kept.edit = edit;
}

export function getEdit(key, messageId) {
  const kept = modes.get(key);
  return kept?.mode.kind === 'edit' && kept.mode.message.id === messageId ? kept.edit : null;
}

// The mode to open a chat in again: none once its message has been deleted.
// allowed: (mode) => whether it can still be replied to or edited there.
export function restoreMode(key, messages, allowed = () => true) {
  const mode = modes.get(key)?.mode;
  if (!mode) return null;
  const now = messages.find((m) => m.id === mode.message.id) || mode.message;
  const next = { ...mode, message: now };
  if (!now.deleted && allowed(next)) return next;
  modes.delete(key);
  return null;
}

// Whether any chat has unsent text (an urgent update waits until there's none).
export const hasDrafts = () => drafts.size > 0 || [...modes.values()].some((m) => m.edit);

export function clearDrafts() {
  drafts.clear();
  modes.clear();
}
