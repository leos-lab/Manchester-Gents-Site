// What's typed in the website chat's message box: a draft, { text, mentions }
// (lib/chatMentions.js), kept outside React state so that only the box
// (components/chat/MessageBox.js) re-renders as you type, never the
// conversation. The chat reads it when it sends (test/chatMentions.test.mjs).
import { EMPTY_DRAFT } from './chatMentions.js';

// Words that couldn't be sent (a photo's caption, when the upload failed)
// put back in the box, before whatever has been typed since.
export function putBack(taken, draft) {
  if (!taken.text || !draft.text) return taken.text ? taken : draft;
  const before = `${taken.text}\n`;
  return { text: before + draft.text, mentions: [...taken.mentions, ...draft.mentions.map((m) => ({ ...m, offset: m.offset + before.length }))] };
}

export function createDraftStore() {
  let draft = EMPTY_DRAFT;
  const listeners = new Set();
  return {
    get: () => draft,
    set(next) {
      if (next === draft) return;
      draft = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
