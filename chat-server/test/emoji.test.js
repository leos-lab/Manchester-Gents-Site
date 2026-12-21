import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSingleEmoji } from '../src/emoji.js';

test('isSingleEmoji: one emoji, including skin tones, flags, joined emojis and keycaps', () => {
  for (const e of ['❤️', '👍🏽', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧', '🇬🇧', '1️⃣']) assert.equal(isSingleEmoji(e), true, e);
});

test('isSingleEmoji: rejects text, several emojis and anything else', () => {
  for (const e of ['a', '', '❤️❤️', '<script>', '👍 ', ':)', '1', null, undefined, 42]) assert.equal(isSingleEmoji(e), false, String(e));
});
