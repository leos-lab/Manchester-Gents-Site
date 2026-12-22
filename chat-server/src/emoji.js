// Reactions are any one emoji: skin tones, flags and joined emojis included,
// as Unicode recommends them (RGI), and nothing else. That shuts out hidden
// tag characters, stacked accents and stray joiners.
const RGI = /^\p{RGI_Emoji}$/v;
const MAX_LENGTH = 32;
const EMOJI_STYLE = '\uFE0F';

export function isSingleEmoji(text) {
  return typeof text === 'string' && text.length <= MAX_LENGTH && RGI.test(text);
}

// The form to store, or null if it isn't one emoji. A character typed in its
// plain-text style (a bare ❤) becomes the emoji style (❤️), so the two don't
// split into separate counts.
export function normaliseEmoji(text) {
  if (isSingleEmoji(text)) return text;
  return typeof text === 'string' && isSingleEmoji(text + EMOJI_STYLE) ? text + EMOJI_STYLE : null;
}
