// Blocking a member on the website, from a chat or from their profile: the
// words (the app's), and keeping what's on screen in step. The chat server
// does the blocking itself. Apart from React, so it can be tested in Node.
import { ChatClient } from './chatClient.js';
import { askChatToken } from './chatTokenRequest.js';
import { changeMessages } from './chatWindow.js';

// "Block Bertie?", for useConfirm. In a chat it also says where to undo it.
export const blockQuestion = (name, { inChat = false } = {}) => ({
  title: `Block ${name}?`,
  body: `You won’t see their messages in group chats, and neither of you can message the other.${inChat ? ' You can unblock them from their profile.' : ''}`,
  action: 'Block',
  danger: true
});

// The line for a block (or unblock) that didn't work.
export function blockError(error, { name, blocked }) {
  const why =
    error?.code === 'signed_out'
      ? 'Your session has ended: sign in again.'
      : ['server_error', 'bad_request', 'unavailable'].includes(error?.code)
        ? 'Something went wrong. Try again in a moment.'
        : 'Check your connection and try again in a moment.';
  return `Couldn’t ${blocked ? 'block' : 'unblock'} ${name}. ${why}`;
}

// The open chat's window (lib/chatWindow.js) without anyone in `ids`: their
// messages go, and their words in other people's replies are hidden, as the
// chat server does for a chat opened from now on. The same window when
// there's nothing to hide.
export function hideBlocked(w, ids) {
  if (!ids.size) return w;
  const theirs = (m) => ids.has(m.sender?.id);
  const quotes = (m) => Boolean(m.replyTo) && !m.replyTo.blocked && ids.has(m.replyTo.sender?.id);
  return changeMessages(w, (list) =>
    list.some((m) => theirs(m) || quotes(m))
      ? list.filter((m) => !theirs(m)).map((m) => (quotes(m) ? { ...m, replyTo: { ...m.replyTo, text: null, imageUrl: null, blocked: true } } : m))
      : list
  );
}

// Your blocks, as the website has them.
export async function askBlocked(fetchImpl = fetch) {
  const res = await fetchImpl('/api/v1/me/blocks', { cache: 'no-store' });
  const { blocked } = await res.json();
  if (!res.ok || !Array.isArray(blocked)) throw new Error(`No block list (${res.status}).`);
  return blocked;
}

// Who you've blocked, as far as this page knows.
//   load      () => Promise of the ids (askBlocked)
//   onChange  ({ added, removed, first }) after a change; `first` for the
//             first answer: blocks from before, not made just now
//   ids       a Set, a new one at each change
//   set       (userId, blocked): just done, here or in another tab
//   sync      asks again, for one made on another device
export function createBlockList({ load, onChange }) {
  let ids = new Set();
  let known = false;
  let changes = 0; // made here: an answer asked for before one may not have it
  let asking = null;

  const become = (next, first) => {
    const added = [...next].filter((id) => !ids.has(id));
    const removed = [...ids].filter((id) => !next.has(id));
    if (!added.length && !removed.length) return;
    ids = next;
    onChange({ added, removed, first });
  };

  const ask = async () => {
    const before = changes;
    let answer;
    try {
      answer = await load();
    } catch {
      return; // offline or signed out: asked again later
    }
    if (changes !== before) return ask();
    const first = !known;
    known = true;
    become(new Set(answer), first);
  };

  return {
    get ids() {
      return ids;
    },
    set(userId, blocked) {
      changes += 1;
      const next = new Set(ids);
      if (blocked) next.add(userId);
      else next.delete(userId);
      become(next, false);
    },
    sync() {
      asking ??= ask().finally(() => {
        asking = null;
      });
      return asking;
    }
  };
}

// The website's other tabs in this browser: a chat open in one shows a block
// made in another straight away. `by` is who made it, as another member may
// have signed in since a tab was opened.
const CHANNEL = 'mg-blocks';
const canTell = () => typeof BroadcastChannel !== 'undefined';

export function tellOtherTabs({ by, userId, blocked }) {
  if (!canTell()) return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ by, userId, blocked });
  channel.close();
}

// Calls back with { userId, blocked }. Returns what stops it.
export function onBlockElsewhere(me, done) {
  if (!canTell()) return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }) => {
    if (data?.by === me && data.userId) done({ userId: data.userId, blocked: Boolean(data.blocked) });
  };
  return () => channel.close();
}

const failed = (code) => Object.assign(new Error(code), { code });

// Blocks (or unblocks) from a page with no chat open: a connection to the chat
// server for just this. It's the chat server's own `block`, so every chat the
// member has open, here or on their phone, leaves the messages out from then
// on. One try: it rejects if there's no connection, and never does it later.
export async function sendBlock({ userId, blocked, askToken = askChatToken, WebSocketImpl }) {
  const answer = await askToken();
  if (answer.signedOut) throw failed('signed_out');
  if (!answer.chatUrl) throw failed('unavailable');
  const client = new ChatClient({ url: answer.chatUrl, getToken: async () => answer.token, WebSocketImpl });
  try {
    await new Promise((resolve, reject) => {
      client.on('status', (status) => {
        if (status === 'unauthorized') reject(failed('signed_out'));
        if (status === 'offline') reject(failed('disconnected'));
      });
      client.request(blocked ? 'block' : 'unblock', { userId }).then(resolve, reject);
      client.connect();
    });
  } finally {
    client.close();
  }
}
