import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSingleEmoji, normaliseEmoji } from '../src/emoji.js';

test('isSingleEmoji: one emoji, including skin tones, flags, joined emojis and keycaps', () => {
  for (const e of ['❤️', '👍🏽', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧', '🇬🇧', '1️⃣']) assert.equal(isSingleEmoji(e), true, e);
});

test('isSingleEmoji: rejects text, several emojis and anything else', () => {
  for (const e of ['a', '', '❤️❤️', '<script>', '👍 ', ':)', '1', null, undefined, 42]) assert.equal(isSingleEmoji(e), false, String(e));
});

test('isSingleEmoji: rejects emojis carrying stacked accents, hidden tag text, stray joiners or selectors', () => {
  const cases = {
    zalgo: '👍' + '\u0301'.repeat(20),
    tags: '👍\u{E0068}\u{E0069}',
    'trailing joiner': '👍\u200D',
    'extra selector': '👍\uFE0F',
    'plain copyright sign': '©',
    'bare keycap': '1\u20E3'
  };
  for (const [name, e] of Object.entries(cases)) assert.equal(isSingleEmoji(e), false, name);
});

test('normaliseEmoji: keeps emojis as they are, gives plain-text characters the emoji style, refuses the rest', () => {
  for (const e of ['❤️', '👍', '👍🏽', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧', '🇬🇧', '1️⃣']) assert.equal(normaliseEmoji(e), e, e);
  assert.equal(normaliseEmoji('❤'), '❤️');
  for (const e of ['a', '', '❤️❤️', '👍 ', '👍' + '\u0301'.repeat(20), '👍\u{E0068}', '👍\u200D', '👍\uFE0F', null, undefined, 7]) {
    assert.equal(normaliseEmoji(e), null, JSON.stringify(e));
  }
});
