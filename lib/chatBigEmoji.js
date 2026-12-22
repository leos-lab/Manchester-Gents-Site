// A copy of the app's mobile/src/lib/bigEmoji.js, shared by the website chat.
// test/chatBigEmoji.test.mjs runs the app's cases against both copies: change both together.
//
// A message that's only emojis, up to three of them, is shown large and
// without its bubble, as Messages and WhatsApp do. Plain JS, tested in Node
// (test/bigEmoji.test.mjs).
//
// The app's engine (Hermes) has no \p{RGI_Emoji}, so the ranges are here.
const VARIATION = 0xfe0f; // "as an emoji"
const JOINER = 0x200d;
const KEYCAP = 0x20e3;
const MOST = 3;

// Symbols that are emojis by themselves. The rest of the symbols below
// 0x1F000 (❤, ™, ☺) are ordinary text unless they ask to be emojis.
const ALONE = new Set(
  (
    '231a 231b 23e9 23ea 23eb 23ec 23f0 23f3 25fd 25fe 2614 2615 2648 2649 264a 264b 264c 264d 264e 264f 2650 2651 2652 2653 267f 2693 26a1 ' +
    '26aa 26ab 26bd 26be 26c4 26c5 26ce 26d4 26ea 26f2 26f3 26f5 26fa 26fd 2705 270a 270b 2728 274c 274e 2753 2754 2755 2757 2795 2796 2797 ' +
    '27b0 27bf 2b1b 2b1c 2b50 2b55'
  )
    .split(' ')
    .map((hex) => parseInt(hex, 16))
);
const within = (code, from, to) => code >= from && code <= to;
const isFlagLetter = (code) => within(code, 0x1f1e6, 0x1f1ff);
const isSkinTone = (code) => within(code, 0x1f3fb, 0x1f3ff);
const isTag = (code) => within(code, 0xe0020, 0xe007f);
const isPicture = (code) =>
  within(code, 0x1f300, 0x1f6ff) ||
  within(code, 0x1f7e0, 0x1f7f0) ||
  within(code, 0x1f900, 0x1faff) ||
  within(code, 0x1f191, 0x1f19a) ||
  within(code, 0x1f201, 0x1f251) ||
  [0x1f004, 0x1f0cf, 0x1f18e].includes(code);
const isSymbol = (code) => [0xa9, 0xae].includes(code) || within(code, 0x203c, 0x3299) || within(code, 0x1f170, 0x1f17f);

// The end of the emoji that starts at `i`, or 0 if there isn't one.
function emojiEnd(codes, i) {
  const code = codes[i];
  if (isFlagLetter(code)) return isFlagLetter(codes[i + 1]) ? i + 2 : 0;
  if (within(code, 0x30, 0x39) || code === 0x23 || code === 0x2a) {
    const mark = codes[i + 1] === VARIATION ? i + 2 : i + 1;
    return codes[mark] === KEYCAP ? mark + 1 : 0;
  }
  let end = i + 1;
  const styled = codes[end] === VARIATION || isSkinTone(codes[end]);
  if (!isPicture(code) && !ALONE.has(code) && !(isSymbol(code) && styled)) return 0;
  if (codes[end] === VARIATION) end += 1;
  if (isSkinTone(codes[end])) end += 1;
  while (isTag(codes[end])) end += 1; // the flags of England, Scotland and Wales
  if (codes[end] !== JOINER) return end;
  // Joined emojis (families, 🏳️‍🌈, 🧑‍🚀) are one. What's joined may leave its style out.
  const next = codes[end + 1];
  if (next == null) return 0;
  return emojiEnd(codes, end + 1) || (isSymbol(next) ? end + 2 : 0);
}

// How many emojis the text is, if it's nothing else and one to three: 1 to 3,
// or 0 for an ordinary message.
export function bigEmoji(text) {
  if (typeof text !== 'string' || !text || text.length > 120) return 0;
  const codes = Array.from(text.replace(/\s+/g, ''), (c) => c.codePointAt(0));
  let count = 0;
  for (let i = 0; i < codes.length; ) {
    i = emojiEnd(codes, i);
    if (!i) return 0;
    count += 1;
    if (count > MOST) return 0;
  }
  return count;
}

// The size to draw them at, by how many.
export const BIG_EMOJI_SIZE = [0, 52, 44, 36];

// Only words count: a photo's caption, a reply or a card keeps its bubble.
export function bigEmojiIn(message) {
  if (!message || message.deleted || message.imageUrl || message.localUri || message.location || message.replyTo || message.preview?.title) return 0;
  if (message.kind && message.kind !== 'TEXT') return 0;
  return bigEmoji(message.body);
}
