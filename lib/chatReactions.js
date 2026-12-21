// A copy of the app's mobile/src/lib/reactions.js, shared by the website chat.
// test/chatReactions.test.mjs runs the app's cases against both copies: change both together.
//
// Reactions: the quick six, what VoiceOver and TalkBack call them, the pill's
// words, recently used emojis and error lines. Plain JS (tested in Node).

// The quick row, in order (the spec's list), with the name read out for each.
export const QUICK_REACTIONS = [
  { emoji: '❤️', name: 'heart' },
  { emoji: '👍', name: 'thumbs up' },
  { emoji: '😂', name: 'laughing' },
  { emoji: '😮', name: 'surprised' },
  { emoji: '😢', name: 'crying' },
  { emoji: '🥃', name: 'whisky' }
];

const NAMES = new Map(QUICK_REACTIONS.map((r) => [r.emoji, r.name]));

// A quick reaction by name; any other emoji as itself (the screen reader
// reads it out by its own name).
export function emojiName(emoji) {
  return NAMES.get(emoji) || emoji;
}

export function reactLabel(emoji) {
  return `React with ${emojiName(emoji)}`;
}

// The pill under a bubble shows the three most used.
export function pillEmojis(summary) {
  return (summary?.counts || []).slice(0, 3).map((c) => c.emoji);
}

// "Reactions: 2 heart, 1 laughing. Show who reacted"
export function pillLabel(summary) {
  const parts = (summary?.counts || []).map((c) => `${c.count} ${emojiName(c.emoji)}`);
  return `Reactions: ${parts.join(', ')}. Show who reacted`;
}

// One reaction per member: picking the one you have takes it off.
export function nextReaction(mine, picked) {
  if (!picked) return null;
  return picked === (mine || null) ? null : picked;
}

// Recently used emojis in the full picker: most recent first, each once.
export const RECENT_MAX = 24;
export const RECENT_KEY = 'mg.emoji.recent';

export function pushRecent(list, emoji, max = RECENT_MAX) {
  return [emoji, ...(list || []).filter((e) => e !== emoji)].slice(0, max);
}

export function parseRecent(raw) {
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((e) => typeof e === 'string' && e))].slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

// What to say when the server turns a reaction down.
export function reactionError(error) {
  switch (error?.code) {
    case 'rate_limited':
      return 'You’re reacting a little fast. Try again in a moment.';
    case 'not_found':
      return 'Couldn’t find that message';
    case 'not_reactable':
      return 'You can’t react to this message.';
    case 'forbidden':
      return 'You can’t react in this chat.';
    case 'bad_emoji':
      return 'That can’t be used as a reaction.';
    default:
      return error?.message || 'Something went wrong. Try again.';
  }
}

// Message info: who reacted with what, one group per emoji. The group with
// your reaction comes first (you first in it), then the most used; people
// keep the server's order (newest first).
export function groupReactions(people, myId) {
  const groups = new Map();
  for (const person of people || []) {
    if (!groups.has(person.emoji)) groups.set(person.emoji, []);
    groups.get(person.emoji).push(person);
  }
  const mineFirst = (list) => [...list.filter((p) => p.user?.id === myId), ...list.filter((p) => p.user?.id !== myId)];
  const hasMine = (g) => g.people.some((p) => p.user?.id === myId);
  return [...groups]
    .map(([emoji, list]) => ({ emoji, people: mineFirst(list) }))
    .sort((a, b) => Number(hasMine(b)) - Number(hasMine(a)) || b.people.length - a.people.length);
}

// Message info refreshes while it's open, when someone reacts or reads: at
// most once every INFO_REFRESH_MS. The first change shows at once; later
// ones inside the wait are folded into one refresh at its end. poke() on each
// change, cancel() when Message info closes.
export const INFO_REFRESH_MS = 2000;

export function infoRefresher(
  refresh,
  { wait = INFO_REFRESH_MS, now = () => Date.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}
) {
  let last = -Infinity;
  let timer = null;
  const run = () => {
    timer = null;
    last = now();
    refresh();
  };
  return {
    poke() {
      if (timer !== null) return;
      const due = last + wait - now();
      if (due <= 0) run();
      else timer = setTimer(run, due);
    },
    cancel() {
      if (timer !== null) clearTimer(timer);
      timer = null;
    }
  };
}
