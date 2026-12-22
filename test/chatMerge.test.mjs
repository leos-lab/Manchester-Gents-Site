// Drift guard: lib/chatMerge.js is a copy of the app's mobile/src/lib/chatMerge.js.
// The app's own cases (mobile/test/chatMerge.test.mjs) run against both copies,
// so the two can't drift apart unnoticed. Change both files together, and copy
// new app cases here.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatMerge.js';
import * as app from '../mobile/src/lib/chatMerge.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website and the app export the same names', () => {
  assert.deepEqual(Object.keys(website).sort(), Object.keys(app).sort());
});

nodeTest('the website file is the app file, byte for byte, under its 3-line header', () => {
  const site = readFileSync(new URL('../lib/chatMerge.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../mobile/src/lib/chatMerge.js', import.meta.url), 'utf8');
  assert.equal(site.split('\n').slice(3).join('\n'), original);
});

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const { applyEdit, applyPreview, applyQuotedChange, applyReaction, applyReadState, dropReadState, emptyReactions, insertMessage, buildReplyTo, optimisticReaction, quoteOf } = lib;

  const summary = (counts, mine = null) => ({
    counts: counts.map(([emoji, count]) => ({ emoji, count })),
    total: counts.reduce((sum, [, count]) => sum + count, 0),
    mine
  });

  const msg = (id, createdAt, extra = {}) => ({ id, roomId: 'r1', kind: 'TEXT', body: `body ${id}`, createdAt, editedAt: null, ...extra });

  // Deep-frozen inputs: any mutation throws.
  function freeze(value) {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }

  test('optimisticReaction: changing mine from ❤️ to 😂 moves the counts', () => {
    const before = freeze(
      summary(
        [
          ['❤️', 1],
          ['👍', 2]
        ],
        '❤️'
      )
    );
    const after = optimisticReaction(before, '😂', '❤️');
    assert.deepEqual(
      after,
      summary(
        [
          ['👍', 2],
          ['😂', 1]
        ],
        '😂'
      )
    );

    const two = freeze(summary([['❤️', 2]], '❤️'));
    assert.deepEqual(
      optimisticReaction(two, '😂', '❤️'),
      summary(
        [
          ['❤️', 1],
          ['😂', 1]
        ],
        '😂'
      )
    );
  });

  test('optimisticReaction: a previousMine missing from counts takes nothing off the total', () => {
    // The summary says 2 people reacted, but previousMine isn't among the
    // counts (an out-of-date guess): only the new reaction is added.
    const stale = freeze(summary([['❤️', 2]], null));
    assert.deepEqual(
      optimisticReaction(stale, '😂', '👍'),
      summary(
        [
          ['❤️', 2],
          ['😂', 1]
        ],
        '😂'
      )
    );
    assert.deepEqual(optimisticReaction(stale, null, '👍'), summary([['❤️', 2]], null));
  });

  test('optimisticReaction: adding, taking off, and no change', () => {
    assert.deepEqual(optimisticReaction(undefined, '🥃', null), summary([['🥃', 1]], '🥃'));
    const mine = freeze(summary([['🥃', 3]], '🥃'));
    assert.deepEqual(optimisticReaction(mine, null, '🥃'), summary([['🥃', 2]], null));
    assert.deepEqual(optimisticReaction(freeze(summary([['🥃', 1]], '🥃')), null), emptyReactions());
    assert.equal(optimisticReaction(mine, '🥃', '🥃'), mine);
    // previousMine defaults to the summary's own.
    assert.deepEqual(
      optimisticReaction(mine, '❤️'),
      summary(
        [
          ['🥃', 2],
          ['❤️', 1]
        ],
        '❤️'
      )
    );
    // Adding to an existing emoji keeps the most used first.
    assert.deepEqual(
      optimisticReaction(
        freeze(
          summary([
            ['❤️', 2],
            ['👍', 2]
          ])
        ),
        '👍',
        null
      ),
      summary(
        [
          ['👍', 3],
          ['❤️', 2]
        ],
        '👍'
      )
    );
  });

  test('applyReaction: the server summary replaces the optimistic one, and twice is idempotent', () => {
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), msg('b', '2026-12-21T10:01:00.000Z', { reactions: summary([['❤️', 1]], '❤️') })]);
    // The member changed their reaction optimistically...
    const optimistic = messages.map((m) => (m.id === 'b' ? { ...m, reactions: optimisticReaction(m.reactions, '😂') } : m));
    // ...then the server's event arrives: no double count.
    const server = freeze(summary([['😂', 1]], '😂'));
    const once = applyReaction(optimistic, { messageId: 'b', reactions: server });
    assert.deepEqual(once[1].reactions, server);
    const twice = applyReaction(once, { messageId: 'b', reactions: server });
    assert.equal(twice, once);
    assert.equal(once[0], optimistic[0]);
  });

  test('applyReaction: unknown and deleted messages are left alone', () => {
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), msg('b', '2026-12-21T10:01:00.000Z', { deleted: true, body: null })]);
    assert.equal(applyReaction(messages, { messageId: 'zz', reactions: summary([['❤️', 1]]) }), messages);
    assert.equal(applyReaction(messages, { messageId: 'b', reactions: summary([['❤️', 1]]) }), messages);
  });

  test('applyEdit replaces the body and editedAt and keeps reactions and preview', () => {
    const preview = { id: 'p1', url: 'https://example.com', kind: 'web', title: 'Example', description: null, siteName: null, imagePath: null };
    const reactions = summary([['❤️', 2]], '❤️');
    const messages = freeze([
      msg('a', '2026-12-21T10:00:00.000Z'),
      msg('b', '2026-12-21T10:01:00.000Z', { reactions, preview, localUri: 'file:///b.jpg' }),
      msg('c', '2026-12-21T10:02:00.000Z')
    ]);
    const edited = freeze({ ...msg('b', '2026-12-21T10:01:00.000Z'), body: 'new words', editedAt: '2026-12-21T11:00:00.000Z', preview: null });
    const next = applyEdit(messages, edited);
    assert.notEqual(next, messages);
    assert.equal(next[1].body, 'new words');
    assert.equal(next[1].editedAt, '2026-12-21T11:00:00.000Z');
    assert.equal(next[1].reactions, reactions);
    assert.equal(next[1].preview, preview);
    assert.equal(next[1].localUri, 'file:///b.jpg');
    assert.equal(next[0], messages[0]);
    assert.equal(next[2], messages[2]);
    // The same edit again (the editor's own reply and the event) changes nothing.
    assert.equal(applyEdit(next, edited), next);
  });

  test('applyEdit: old messages with no reactions or preview fields, unknown ids, deleted messages', () => {
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), msg('d', '2026-12-21T10:01:00.000Z', { deleted: true, body: null })]);
    const next = applyEdit(messages, {
      ...msg('a', '2026-12-21T10:00:00.000Z'),
      body: 'edited',
      editedAt: '2026-12-21T12:00:00.000Z',
      reactions: summary([['👍', 1]])
    });
    assert.deepEqual(next[0].reactions, emptyReactions());
    assert.equal(next[0].preview, null);
    assert.equal(applyEdit(messages, { ...msg('zz', '2026-12-21T10:00:00.000Z'), body: 'x' }), messages);
    assert.equal(applyEdit(messages, { ...msg('d', '2026-12-21T10:01:00.000Z'), body: 'back' }), messages);
  });

  test('applyPreview sets or clears one card', () => {
    const preview = freeze({ id: 'p1', url: 'https://example.com', kind: 'web', title: 'Example', description: null, siteName: null, imagePath: null });
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), msg('b', '2026-12-21T10:01:00.000Z')]);
    const shown = applyPreview(messages, { messageId: 'b', preview });
    assert.equal(shown[1].preview, preview);
    assert.equal(shown[0], messages[0]);
    assert.equal(applyPreview(shown, { messageId: 'b', preview: { ...preview } }), shown);
    const gone = applyPreview(shown, { messageId: 'b', preview: null });
    assert.equal(gone[1].preview, null);
    // A message with no preview field already shows none.
    assert.equal(applyPreview(messages, { messageId: 'a', preview: null }), messages);
    assert.equal(applyPreview(messages, { messageId: 'zz', preview }), messages);
  });

  test('applyReadState ignores an older at, moves forward, and removes on null', () => {
    const states = freeze([
      { userId: 'sam', name: 'Sam', photoUrl: null, at: '2026-12-21T10:05:00.000Z' },
      { userId: 'jo', name: 'Jo', photoUrl: 'p.jpg', at: '2026-12-21T10:00:00.000Z' }
    ]);
    assert.equal(applyReadState(states, { userId: 'sam', at: '2026-12-21T10:01:00.000Z' }), states);
    assert.equal(applyReadState(states, { userId: 'sam', at: '2026-12-21T10:05:00.000Z' }), states);

    const later = applyReadState(states, { userId: 'jo', at: '2026-12-21T10:09:00.000Z' });
    // Newest first, keeping the name and photo from the list.
    assert.deepEqual(later, [
      { userId: 'jo', name: 'Jo', photoUrl: 'p.jpg', at: '2026-12-21T10:09:00.000Z' },
      { userId: 'sam', name: 'Sam', photoUrl: null, at: '2026-12-21T10:05:00.000Z' }
    ]);
    assert.equal(later[1], states[0]);

    assert.deepEqual(applyReadState(states, { userId: 'sam', at: null }), [states[1]]);
    assert.equal(applyReadState(states, { userId: 'zz', at: null }), states);

    // Someone new: placed by time.
    const added = applyReadState(states, { userId: 'al', at: '2026-12-21T10:02:00.000Z' });
    assert.deepEqual(
      added.map((s) => s.userId),
      ['sam', 'al', 'jo']
    );
    assert.deepEqual(applyReadState(undefined, { userId: 'al', at: '2026-12-21T10:02:00.000Z' }), [{ userId: 'al', at: '2026-12-21T10:02:00.000Z' }]);
  });

  test('dropReadState takes one member out (a member you block)', () => {
    const states = freeze([
      { userId: 'sam', name: 'Sam', photoUrl: null, at: '2026-12-21T10:05:00.000Z' },
      { userId: 'jo', name: 'Jo', photoUrl: null, at: '2026-12-21T10:00:00.000Z' }
    ]);
    assert.deepEqual(dropReadState(states, 'sam'), [states[1]]);
    assert.equal(dropReadState(states, 'zz'), states);
    assert.deepEqual(dropReadState(undefined, 'zz'), []);
  });

  test('insertMessage places by createdAt (oldest first), ties by id', () => {
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), msg('c', '2026-12-21T10:02:00.000Z'), msg('e', '2026-12-21T10:04:00.000Z')]);
    const order = (list) => list.map((m) => m.id);
    assert.deepEqual(order(insertMessage(messages, msg('f', '2026-12-21T10:05:00.000Z'))), ['a', 'c', 'e', 'f']);
    assert.deepEqual(order(insertMessage(messages, msg('b', '2026-12-21T10:01:00.000Z'))), ['a', 'b', 'c', 'e']);
    assert.deepEqual(order(insertMessage(messages, msg('0', '2026-12-21T09:00:00.000Z'))), ['0', 'a', 'c', 'e']);
    assert.deepEqual(order(insertMessage(messages, msg('d', '2026-12-21T10:02:00.000Z'))), ['a', 'c', 'd', 'e']);
    assert.deepEqual(order(insertMessage(messages, msg('b', '2026-12-21T10:02:00.000Z'))), ['a', 'b', 'c', 'e']);
    assert.deepEqual(order(insertMessage([], msg('a', '2026-12-21T10:00:00.000Z'))), ['a']);
    assert.deepEqual(order(insertMessage(undefined, msg('a', '2026-12-21T10:00:00.000Z'))), ['a']);
  });

  test('insertMessage replaces the optimistic copy (same clientId) and never duplicates', () => {
    const optimistic = { ...msg('pending:m1', '2026-12-21T10:03:00.000Z'), clientId: 'm1', status: 'pending' };
    const messages = freeze([msg('a', '2026-12-21T10:00:00.000Z'), optimistic, msg('e', '2026-12-21T10:04:00.000Z')]);
    // The server's copy is a little earlier than the phone's clock said.
    const confirmed = freeze({ ...msg('x1', '2026-12-21T10:01:00.000Z'), clientId: 'm1' });
    const next = insertMessage(messages, confirmed);
    assert.deepEqual(
      next.map((m) => m.id),
      ['a', 'x1', 'e']
    );
    assert.equal(next[1].status, undefined);

    // The same message again (the `sent` reply after the `message` event, or a rejoin).
    const again = insertMessage(next, { ...confirmed, body: 'newer copy' });
    assert.deepEqual(
      again.map((m) => m.id),
      ['a', 'x1', 'e']
    );
    assert.equal(again[1].body, 'newer copy');
    assert.equal(insertMessage(next, next[1]), next);
  });

  test('quoteOf builds a reply quote like the server sends', () => {
    const sender = { id: 'sam', name: 'Sam', isAdmin: false };
    assert.deepEqual(quoteOf({ ...msg('a', '2026-12-21T10:00:00.000Z'), body: 'Pint later?', sender }), {
      id: 'a',
      kind: 'TEXT',
      sender: { id: 'sam', name: 'Sam' },
      text: 'Pint later?',
      imageUrl: null,
      deleted: false,
      blocked: false
    });
    assert.deepEqual(quoteOf({ id: 'p', kind: 'IMAGE', body: 'At the bar', imageUrl: 'pinstripe:9', sender }), {
      id: 'p',
      kind: 'IMAGE',
      sender: { id: 'sam', name: 'Sam' },
      text: 'At the bar',
      imageUrl: 'pinstripe:9',
      deleted: false,
      blocked: false
    });
    const location = quoteOf({ id: 'l', kind: 'LOCATION', body: null, location: { latitude: 1, longitude: 2, name: 'Bar' }, sender: null });
    assert.equal(location.text, null);
    assert.equal(location.sender, null);
    const deleted = quoteOf({ id: 'd', kind: 'IMAGE', body: null, imageUrl: 'pinstripe:1', deleted: true, sender });
    assert.equal(deleted.text, null);
    assert.equal(deleted.imageUrl, null);
    assert.equal(deleted.deleted, true);
    assert.equal(quoteOf({ id: 'e', kind: 'TEXT', body: '', sender }).text, null);
    // 200 characters as people see them: a family emoji counts once.
    const long = '👨‍👩‍👧'.repeat(250);
    const cut = quoteOf({ id: 'f', kind: 'TEXT', body: long, sender }).text;
    assert.equal(cut, '👨‍👩‍👧'.repeat(200));
  });

  test('buildReplyTo: the server’s replyTo shape, cut at 200 graphemes', () => {
    assert.equal(quoteOf, buildReplyTo);
    const sender = { id: 'sam', name: 'Sam', isAdmin: true, photoUrl: 'x' };
    const original = freeze({ ...msg('a', '2026-12-21T10:00:00.000Z'), body: 'Pint later?', sender, reactions: emptyReactions(), preview: null });
    assert.deepEqual(buildReplyTo(original), {
      id: 'a',
      kind: 'TEXT',
      sender: { id: 'sam', name: 'Sam' },
      text: 'Pint later?',
      imageUrl: null,
      deleted: false,
      blocked: false
    });
    // 199 letters then a flag (two code points, one grapheme), then more: the
    // flag is kept whole as the 200th, nothing after it.
    const body = `${'a'.repeat(199)}🇬🇧bcd`;
    const text = buildReplyTo({ id: 'b', kind: 'TEXT', body, sender }).text;
    assert.equal(text, `${'a'.repeat(199)}🇬🇧`);
    assert.equal(text.endsWith('🇬🇧'), true);
    // A skin-toned thumbs up straddling the cut isn't split from its tone.
    const toned = buildReplyTo({ id: 'c', kind: 'TEXT', body: `${'x'.repeat(199)}👍🏽 after`, sender }).text;
    assert.equal(toned, `${'x'.repeat(199)}👍🏽`);
    // Exactly 200 stays as it is.
    assert.equal(buildReplyTo({ id: 'd', kind: 'TEXT', body: 'z'.repeat(200), sender }).text, 'z'.repeat(200));
    // A photo quotes its caption; a location has no words.
    assert.equal(buildReplyTo({ id: 'p', kind: 'IMAGE', body: 'At the bar', imageUrl: 'pinstripe:9', sender }).text, 'At the bar');
    assert.equal(buildReplyTo({ id: 'l', kind: 'LOCATION', body: 'ignored', location: { latitude: 1, longitude: 2 }, sender }).text, null);
  });

  test('applyEdit ignores an edit older than the one shown (two phones at once)', () => {
    const list = freeze([
      msg('a', '2026-12-21T10:00:00.000Z', { body: 'newest words', editedAt: '2026-12-21T10:05:00.000Z', reactions: emptyReactions(), preview: null })
    ]);
    const older = { ...list[0], body: 'older words', editedAt: '2026-12-21T10:04:00.000Z' };
    assert.equal(applyEdit(list, older), list);
    // Without an editedAt it can't be newer either.
    assert.equal(applyEdit(list, { ...list[0], body: 'no time', editedAt: null }), list);
    const newer = { ...list[0], body: 'later still', editedAt: '2026-12-21T10:06:00.000Z' };
    assert.equal(applyEdit(list, newer)[0].body, 'later still');
    // A first edit of a message never edited applies.
    const fresh = freeze([msg('b', '2026-12-21T10:00:00.000Z', { reactions: emptyReactions(), preview: null })]);
    assert.equal(applyEdit(fresh, { ...fresh[0], body: 'edited', editedAt: '2026-12-21T10:01:00.000Z' })[0].body, 'edited');
  });

  test('applyQuotedChange keeps quotes in step with an edit or a deletion', () => {
    const sam = { id: 'sam', name: 'Sam' };
    const quote = { id: 'o', kind: 'TEXT', sender: sam, text: 'Pint later?', imageUrl: null, deleted: false, blocked: false };
    const list = freeze([
      msg('o', '2026-12-21T10:00:00.000Z', { body: 'Pint later?', sender: sam }),
      msg('r1', '2026-12-21T10:01:00.000Z', { replyToId: 'o', replyTo: quote }),
      msg('r2', '2026-12-21T10:02:00.000Z', { replyToId: 'o', replyTo: { ...quote, text: null, blocked: true } }),
      msg('x', '2026-12-21T10:03:00.000Z')
    ]);
    const edited = applyQuotedChange(list, { ...list[0], body: 'Two pints later?', editedAt: '2026-12-21T10:04:00.000Z' });
    assert.equal(edited[1].replyTo.text, 'Two pints later?');
    assert.deepEqual(edited[1].replyTo.sender, sam);
    assert.equal(edited[2], list[2], 'a blocked quote stays hidden');
    assert.equal(edited[3], list[3]);
    assert.equal(edited[0], list[0]);
    // The same words again: nothing changes.
    assert.equal(applyQuotedChange(list, list[0]), list);
    const gone = applyQuotedChange(list, { id: 'o', deleted: true });
    assert.deepEqual(gone[1].replyTo, { ...quote, text: null, imageUrl: null, deleted: true });
    assert.equal(gone[2].replyTo.deleted, true);
    assert.equal(gone[2].replyTo.blocked, true);
    assert.equal(applyQuotedChange(list, { id: 'nobody', deleted: true }), list);
    assert.equal(applyQuotedChange(list, null), list);
  });
}
