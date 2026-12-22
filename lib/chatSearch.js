// A copy of the app's mobile/src/lib/chatSearch.js, shared by the website chat.
// test/chatSearch.test.mjs runs the app's cases against both copies: change both together.
//
// Search inside a chat: what's typed, the answers and how a result reads.
// Plain JS with no React Native imports so it can be tested in Node.

// As the chat server has them (chat-server/src/search.js).
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
// How long typing pauses before a search is sent.
export const TYPING_PAUSE_MS = 250;
// The most of a long message a result carries (the list cuts it to its lines).
const SNIPPET_MAX = 200;
// How much of a message is shown before the first match, once it's far in.
const LEAD = 30;

const trimmed = (text) => [...String(text || '').trim()].slice(0, MAX_QUERY).join('').trim();

// Finds q in text the way the server does: any case, either kind of apostrophe.
function matcher(q) {
  const words = String(q || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return null;
  const source = words.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/['’‘]/g, "['’‘]");
  return new RegExp(source, 'giu');
}

// A message as a result shows it, on one line: [{ text, hit }], the matches
// marked. A match far into a long message has a little of what's before it.
export function snippetParts(body, q) {
  const text = String(body || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  const find = matcher(q);
  const first = find ? text.search(find) : -1;
  let start = 0;
  if (first > LEAD * 2) {
    // From the start of a word, if there is one near.
    const space = text.indexOf(' ', first - LEAD);
    start = space !== -1 && space < first ? space + 1 : first;
  }
  const rest = [...text.slice(start)];
  const shown = `${start ? '…' : ''}${rest.slice(0, SNIPPET_MAX).join('')}${rest.length > SNIPPET_MAX ? '…' : ''}`;
  const parts = [];
  let at = 0;
  if (find) {
    for (const match of shown.matchAll(find)) {
      if (match.index > at) parts.push({ text: shown.slice(at, match.index), hit: false });
      parts.push({ text: match[0], hit: true });
      at = match.index + match[0].length;
    }
  }
  if (at < shown.length) parts.push({ text: shown.slice(at), hit: false });
  return parts;
}

// "You", their name, or that they've left the club.
export const senderName = (result, myId) => (result.sender ? (result.sender.id === myId ? 'You' : result.sender.name) : 'Former member');

// What's said when a search can't be answered.
export function searchError(error) {
  switch (error?.code) {
    case 'disconnected':
      return { offline: true, title: 'You’re offline', message: 'Search works again once you’re back online.' };
    case 'unknown_type':
      return { title: 'Search isn’t available yet', message: 'Try again later.' };
    case 'rate_limited':
      return { title: 'That was a little fast', message: 'Give it a moment, then try again.' };
    case 'forbidden':
      return { title: 'You’re not in this chat', message: 'Only the people in a chat can search it.' };
    default:
      return { title: 'Couldn’t search', message: 'Something went wrong. Try again in a moment.' };
  }
}

// "3 messages found", for screen readers once an answer is in.
export function countLine({ results, more }) {
  if (!results.length) return 'No messages found';
  if (more) return `The latest ${results.length} messages found`;
  return results.length === 1 ? '1 message found' : `${results.length} messages found`;
}

const NOTHING = { q: '', status: 'idle', results: [], foundFor: '', more: false, loadingMore: false, error: null };

// One chat's search. `ask(q, before)` resolves { results, more } from the
// server. Typing waits for a pause, and an answer to anything but what's
// typed now is dropped. `state` (a new object at each change):
//   q          what's searched for now ('' when too short)
//   status     'idle' (nothing to search for) | 'loading' | 'done' | 'error'
//   results    newest first; the last answer's stay while a new one loads
//   foundFor   the words they were found by
//   more       there are older ones: call loadMore()
//   error      searchError's line, also when loading more failed
export class ChatSearch {
  constructor({ ask, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
    this.ask = ask;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.state = NOTHING;
    this.listeners = new Set();
    this.timer = null;
    this.ticket = 0;
    this.subscribe = (fn) => {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    };
    this.getState = () => this.state;
  }

  set(change) {
    this.state = { ...this.state, ...change };
    for (const fn of this.listeners) fn();
  }

  type(text) {
    const words = trimmed(text);
    const q = [...words].length >= MIN_QUERY ? words : '';
    if (q === this.state.q) return;
    this.stop();
    if (!q) {
      this.set(NOTHING);
      return;
    }
    this.set({ q, status: 'loading', error: null, loadingMore: false });
    this.timer = this.setTimer(() => this.run(), TYPING_PAUSE_MS);
  }

  async run() {
    const { q } = this.state;
    const mine = ++this.ticket;
    try {
      const { results, more } = await this.ask(q);
      if (mine === this.ticket) this.set({ status: 'done', results, more: Boolean(more), foundFor: q, error: null });
    } catch (error) {
      if (mine === this.ticket) this.set({ status: 'error', results: [], more: false, error: searchError(error) });
    }
  }

  // The next page, as the list nears its end. One at a time; after a failure
  // only when asked to by hand (retry).
  async loadMore() {
    const { q, status, results, more, loadingMore, error } = this.state;
    if (status !== 'done' || !more || loadingMore || error) return;
    // Everything found so far has been taken out: start again.
    if (!results.length) return this.run();
    const mine = ++this.ticket;
    this.set({ loadingMore: true });
    try {
      const page = await this.ask(q, results[results.length - 1].id);
      if (mine !== this.ticket) return;
      const seen = new Set(this.state.results.map((m) => m.id));
      this.set({ results: [...this.state.results, ...page.results.filter((m) => !seen.has(m.id))], more: Boolean(page.more), loadingMore: false });
    } catch (e) {
      if (mine === this.ticket) this.set({ loadingMore: false, error: searchError(e) });
    }
  }

  retry() {
    const { q, status, error } = this.state;
    if (!q || !error) return;
    if (status === 'done') {
      this.set({ error: null });
      this.loadMore();
      return;
    }
    this.stop();
    this.set({ status: 'loading', error: null });
    this.run();
  }

  // Back online: whatever couldn't be asked is asked again.
  online() {
    if (this.state.error?.offline) this.retry();
  }

  // Takes out results that shouldn't be there any more (deleted, or from
  // someone just blocked).
  drop(gone) {
    const results = this.state.results.filter((m) => !gone(m));
    if (results.length !== this.state.results.length) this.set({ results });
  }

  // Forgets what's on its way (new words typed, or the search closed).
  stop() {
    this.clearTimer(this.timer);
    this.ticket += 1;
  }
}
