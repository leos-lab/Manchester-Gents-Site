// Blocking a member on the website, from a chat or from their profile: the
// words (the app's), and keeping what's on screen in step. The chat server
// does the blocking itself. Apart from React, so it can be tested in Node.
import { ChatClient } from './chatClient.js';
import { ANSWER_MS, askChatToken, untilAnswered } from './chatTokenRequest.js';
import { changeMessages } from './chatWindow.js';
import { EMAIL_UNVERIFIED } from './emailCheck.js';

const failed = (code) => Object.assign(new Error(code), { code });

// "Block Bertie?", for useConfirm. In a chat it also says where to undo it.
export const blockQuestion = (name, { inChat = false } = {}) => ({
  title: `Block ${name}?`,
  body: `You won’t see their messages in group chats, and neither of you can message the other.${inChat ? ' You can unblock them from their profile.' : ''}`,
  action: 'Block',
  danger: true
});

// The line for a block (or unblock) that didn't work, or that may have
// (`unsure`: its answer was lost, and so was the one about whether it did).
export function blockError(error, { name, blocked }) {
  if (error?.unsure) return `We couldn’t check whether ${name} was ${blocked ? 'blocked' : 'unblocked'}. Check your connection and try again in a moment.`;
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

// Your blocks, as the website has them. Signed out, it throws `signed_out`.
export async function askBlocked(fetchImpl = fetch) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ANSWER_MS) : undefined;
  const res = await fetchImpl('/api/v1/me/blocks', { cache: 'no-store', signal });
  if (res.status === 401) throw failed('signed_out');
  const { blocked, code } = await res.json();
  if (res.status === 403 && code === EMAIL_UNVERIFIED) throw failed('signed_out');
  if (!res.ok || !Array.isArray(blocked)) throw new Error(`No block list (${res.status}).`);
  return blocked;
}

// Who you've blocked, as far as this page knows.
//   ids       who the page came with, if it says (a profile does)
//   load      () => Promise of the ids (askBlocked)
//   onChange  ({ added, removed, first }) after a change; `first` for the
//             first answer: blocks from before, not made just now
//   onStatus  (status) after that changes
// and what comes back:
//   ids       a Set, a new one at each change
//   status    'asking' until the first answer, 'failed' if it hasn't come
//             yet and a try at it failed, then 'known'
//   set       (userId, blocked): just done, here or in another tab
//   sync      asks again, for one made on another device, until it's answered
//   stop      the page has gone: nothing more is asked, or listened to
export function createBlockList({ ids: start = [], load, onChange, onStatus = () => {}, ...timers }) {
  let ids = new Set(start);
  let status = 'asking';
  let changes = 0; // made here: an answer asked for before one may not have it
  let asking = null;

  const become = (next, first) => {
    const added = [...next].filter((id) => !ids.has(id));
    const removed = [...ids].filter((id) => !next.has(id));
    if (!added.length && !removed.length) return;
    ids = next;
    onChange({ added, removed, first });
  };
  const setStatus = (next) => {
    if (status === next || status === 'known') return;
    status = next;
    onStatus(next);
  };

  const sync = () => {
    if (asking) return asking.now();
    let before;
    asking = untilAnswered(
      async () => {
        before = changes;
        try {
          return { answer: await load() };
        } catch (error) {
          if (error?.code !== 'signed_out') throw error;
          return { answer: null }; // no use asking again
        }
      },
      {
        ...timers,
        onAnswer: ({ answer }) => {
          asking = null;
          if (!answer) return setStatus('failed');
          if (changes !== before) return sync();
          const first = status !== 'known';
          setStatus('known');
          become(new Set(answer), first);
        },
        onFail: () => setStatus('failed')
      }
    );
  };

  return {
    get ids() {
      return ids;
    },
    get status() {
      return status;
    },
    set(userId, blocked) {
      changes += 1;
      const next = new Set(ids);
      if (blocked) next.add(userId);
      else next.delete(userId);
      become(next, false);
    },
    sync,
    stop() {
      asking?.stop();
      asking = null;
    }
  };
}

// What the foot of a DM you can't post in says. The chat server only says
// that you can't, so that they've blocked you (which is never put that way)
// is what's left once your own block is known not to be why.
//   'yours'   you've blocked them, or just unblocked them and the chat hasn't
//             said yet whether you can post now (`unblocking`)
//   'theirs'  you can't message them
//   'asking'  not known yet; 'unsure' the same, and it's taking a while
export function directFoot({ blocked, unblocking, status }) {
  if (blocked || unblocking) return 'yours';
  if (status === 'known') return 'theirs';
  return status === 'failed' ? 'unsure' : 'asking';
}

// Joining a chat again brings what a change to your blocks changed in it, but
// only a join asked for since then: a slow one from before may still be on
// its way. They're told apart by `ref`, which goes up with each request.
//   changed  (ref, afresh): your blocks changed, and requests from `ref` on
//            know it; `afresh` if someone was unblocked, as their messages
//            belong all through the chat
//   read     (reply) => { stale, afresh }: a join from before the change, or
//            one to open the chat afresh with (once)
//   reset    another connection, which counts from the start
export function createJoinCheck() {
  let from = 0;
  let afresh = false;
  return {
    changed(ref, needsAfresh) {
      from = ref;
      afresh = afresh || needsAfresh;
    },
    read(reply) {
      if (reply.ref < from) return { stale: true, afresh: false };
      const answer = { stale: false, afresh };
      afresh = false;
      return answer;
    },
    reset() {
      from = 0;
      afresh = false;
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

// A block (or unblock) that seemed to fail may have been done, its answer lost
// on the way. Comes back if it was; otherwise throws `error`, with `unsure`
// if the website can't say either.
async function doneAfterAll(error, { userId, blocked, ask }) {
  let ids;
  try {
    ids = await ask();
  } catch {
    throw Object.assign(error, { unsure: true });
  }
  if (ids.includes(userId) !== blocked) throw error;
}

// Blocks (or unblocks) over an open chat's connection. Only if it's connected
// now: never later, once it has said it couldn't.
export async function requestBlock(client, { userId, blocked, ask = askBlocked }) {
  if (client?.status !== 'ready') throw failed('disconnected');
  try {
    await client.request(blocked ? 'block' : 'unblock', { userId });
  } catch (error) {
    await doneAfterAll(error, { userId, blocked, ask });
  }
}

// Blocks (or unblocks) from a page with no chat open: a connection to the chat
// server for just this. It's the chat server's own `block`, so every chat the
// member has open, here or on their phone, leaves the messages out from then
// on. One try: it rejects if there's no connection, and never does it later.
export async function sendBlock({ userId, blocked, askToken = askChatToken, ask = askBlocked, WebSocketImpl, patience = 15000 }) {
  const answer = await askToken();
  if (answer.signedOut) throw failed('signed_out');
  if (!answer.chatUrl) throw failed('unavailable');
  const client = new ChatClient({ url: answer.chatUrl, getToken: async () => answer.token, WebSocketImpl });
  let giveUp;
  try {
    await new Promise((resolve, reject) => {
      // Connected to a server that says nothing: nothing's been sent yet.
      giveUp = setTimeout(() => reject(failed('timeout')), patience);
      client.on('status', (status) => {
        if (status === 'unauthorized') reject(failed('signed_out'));
        if (status === 'offline') reject(failed('disconnected'));
      });
      client.on('ready', resolve);
      client.connect();
    });
    // Whatever happens to it, the connection ends before the website's asked:
    // left open, it would connect again.
    await requestBlock(client, {
      userId,
      blocked,
      ask: () => {
        client.close();
        return ask();
      }
    });
  } finally {
    clearTimeout(giveUp);
    client.close();
  }
}
