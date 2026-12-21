// Reactions are any one emoji: skin tones, flags and joined emojis included
// (one grapheme), and nothing else.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3/u;
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function isSingleEmoji(text) {
  if (typeof text !== 'string' || !text || text.length > 32) return false;
  const graphemes = [...segmenter.segment(text)];
  return graphemes.length === 1 && EMOJI.test(text);
}
