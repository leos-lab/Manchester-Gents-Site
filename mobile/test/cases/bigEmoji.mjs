// What counts as a big emoji message, run against the app's copy and the
// website's (test/chatBigEmoji.test.mjs).
import assert from 'node:assert/strict';

export function bigEmojiCases(test, { bigEmoji, bigEmojiIn, BIG_EMOJI_SIZE }) {
  test('one to three emojis alone count', () => {
    assert.equal(bigEmoji('🥃'), 1);
    assert.equal(bigEmoji('🥃🎉'), 2);
    assert.equal(bigEmoji(' 🥃 🎉\n🥳 '), 3);
    assert.equal(bigEmoji('🥃🎉🥳🕺'), 0);
  });

  test('joined, toned, flag and keycap emojis are one each', () => {
    for (const one of ['👍🏽', '👨‍👩‍👧‍👦', '🏳️‍🌈', '🏳️‍⚧️', '🇬🇧', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '1️⃣', '❤️', '❤️‍🔥', '🧑🏿‍🚀', '👩🏻‍❤️‍💋‍👨🏽', '☝🏼', '🤷‍♂️']) {
      assert.equal(bigEmoji(one), 1, one);
    }
    assert.equal(bigEmoji('🇬🇧🇫🇷'), 2);
  });

  test('every emoji Unicode recommends', () => {
    const rgi = new RegExp('^\\p{RGI_Emoji}$', 'v');
    const missed = [];
    const extra = [];
    for (let code = 0x21; code < 0x1fb00; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const char = String.fromCodePoint(code);
      for (const text of [char, `${char}\ufe0f`]) if (rgi.test(text) && bigEmoji(text) !== 1) missed.push(text);
      // Below the emoji blocks, a character by itself is ordinary text.
      if (code < 0x1f000 && !rgi.test(char) && bigEmoji(char)) extra.push(char);
    }
    assert.deepEqual(missed, []);
    assert.deepEqual(extra, []);
  });

  test('words, numbers and symbols don’t', () => {
    for (const text of ['', '   ', null, undefined, 'hi 🥃', '🥃!', '3', '#', '100', '™', '❤', '…', '🇬', '👍‍', '永', '🥃a']) assert.equal(bigEmoji(text), 0, String(text));
  });

  test('only a plain message: not a caption, a reply, a deleted one or an announcement', () => {
    const message = { kind: 'TEXT', body: '🥃🎉' };
    assert.equal(bigEmojiIn(message), 2);
    assert.equal(bigEmojiIn({ ...message, imageUrl: '/x' }), 0);
    assert.equal(bigEmojiIn({ ...message, localUri: 'file:///x' }), 0);
    assert.equal(bigEmojiIn({ ...message, replyTo: { id: 'a' } }), 0);
    assert.equal(bigEmojiIn({ ...message, deleted: true }), 0);
    assert.equal(bigEmojiIn({ ...message, kind: 'ANNOUNCEMENT' }), 0);
    assert.equal(bigEmojiIn(null), 0);
    // An ordinary message has no size of its own.
    assert.ok(!BIG_EMOJI_SIZE[0] && BIG_EMOJI_SIZE.length === 4);
  });
}
