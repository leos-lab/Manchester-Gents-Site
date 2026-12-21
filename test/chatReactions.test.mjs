// Drift guard: lib/chatReactions.js is a copy of the app's mobile/src/lib/reactions.js.
// The app's own cases (mobile/test/reactions.test.mjs) run against both copies,
// so the two can't drift apart unnoticed. Change both files together, and copy
// new app cases here.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatReactions.js';
import * as app from '../mobile/src/lib/reactions.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website and the app export the same names', () => {
  assert.deepEqual(Object.keys(website).sort(), Object.keys(app).sort());
});

nodeTest('the website file is the app file, byte for byte, under its 3-line header', () => {
  const site = readFileSync(new URL('../lib/chatReactions.js', import.meta.url), 'utf8');
  const original = readFileSync(new URL('../mobile/src/lib/reactions.js', import.meta.url), 'utf8');
  assert.equal(site.split('\n').slice(3).join('\n'), original);
});

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const { INFO_REFRESH_MS, QUICK_REACTIONS, RECENT_MAX, emojiName, groupReactions, infoRefresher, nextReaction, parseRecent, pillEmojis, pillLabel, pushRecent, reactLabel, reactionError } = lib;

  const summary = (counts, mine = null) => ({
    counts: counts.map(([emoji, count]) => ({ emoji, count })),
    total: counts.reduce((sum, [, count]) => sum + count, 0),
    mine
  });

  test('the six quick reactions, in order', () => {
    assert.deepEqual(
      QUICK_REACTIONS.map((r) => r.emoji),
      ['❤️', '👍', '😂', '😮', '😢', '🥃']
    );
  });

  test('emoji names and labels: the quick six by name, others as themselves', () => {
    assert.equal(emojiName('❤️'), 'heart');
    assert.equal(emojiName('😂'), 'laughing');
    assert.equal(emojiName('🎉'), '🎉');
    assert.equal(reactLabel('❤️'), 'React with heart');
    assert.equal(reactLabel('🥃'), 'React with whisky');
    assert.equal(reactLabel('🎉'), 'React with 🎉');
  });

  test('pill: up to three emojis, and its label lists every count', () => {
    const s = summary([
      ['❤️', 2],
      ['😂', 1],
      ['👍', 1],
      ['🎉', 1]
    ]);
    assert.deepEqual(pillEmojis(s), ['❤️', '😂', '👍']);
    assert.equal(pillLabel(s), 'Reactions: 2 heart, 1 laughing, 1 thumbs up, 1 🎉. Show who reacted');
    assert.equal(
      pillLabel(
        summary([
          ['❤️', 2],
          ['😂', 1]
        ])
      ),
      'Reactions: 2 heart, 1 laughing. Show who reacted'
    );
    assert.deepEqual(pillEmojis(undefined), []);
  });

  test('nextReaction: picking your own again takes it off', () => {
    assert.equal(nextReaction(null, '❤️'), '❤️');
    assert.equal(nextReaction('❤️', '😂'), '😂');
    assert.equal(nextReaction('❤️', '❤️'), null);
    assert.equal(nextReaction('❤️', null), null);
    assert.equal(nextReaction(undefined, undefined), null);
  });

  test('recently used: most recent first, deduped, 24 at most', () => {
    assert.equal(RECENT_MAX, 24);
    assert.deepEqual(pushRecent(['😂', '❤️'], '❤️'), ['❤️', '😂']);
    assert.deepEqual(pushRecent([], '🎉'), ['🎉']);
    const full = Array.from({ length: 24 }, (_, i) => String(i));
    const next = pushRecent(full, 'x');
    assert.equal(next.length, 24);
    assert.equal(next[0], 'x');
    assert.equal(next[23], '22');
    assert.deepEqual(pushRecent(undefined, '🥃'), ['🥃']);
  });

  test('recently used: parsing what was stored', () => {
    assert.deepEqual(parseRecent('["😂","❤️","😂"]'), ['😂', '❤️']);
    assert.deepEqual(parseRecent(null), []);
    assert.deepEqual(parseRecent('not json'), []);
    assert.deepEqual(parseRecent('{"a":1}'), []);
    assert.deepEqual(parseRecent('["😂", 3, "", null]'), ['😂']);
    assert.equal(parseRecent(JSON.stringify(Array.from({ length: 40 }, (_, i) => String(i)))).length, 24);
  });

  test('reaction errors: a short friendly line for rate limits', () => {
    assert.equal(reactionError({ code: 'rate_limited', message: 'Slow down a little.' }), 'You’re reacting a little fast. Try again in a moment.');
    assert.equal(reactionError({ code: 'not_found', message: 'x' }), 'Couldn’t find that message');
    assert.equal(reactionError({ code: 'not_reactable' }), 'You can’t react to this message.');
    assert.equal(reactionError({ code: 'forbidden' }), 'You can’t react in this chat.');
    assert.equal(reactionError({ code: 'bad_emoji' }), 'That can’t be used as a reaction.');
    assert.equal(reactionError({ code: 'other', message: 'Something else.' }), 'Something else.');
    assert.equal(reactionError(undefined), 'Something went wrong. Try again.');
  });

  test('groupReactions: by emoji, yours first, then most used', () => {
    const people = [
      { user: { id: 'me', name: 'Me' }, emoji: '😂', at: '2026-12-21T10:00:00Z' },
      { user: { id: 'a', name: 'Alfie' }, emoji: '❤️', at: '2026-12-21T10:05:00Z' },
      { user: { id: 'b', name: 'Bertie' }, emoji: '❤️', at: '2026-12-21T10:04:00Z' },
      { user: { id: 'c', name: 'Cal' }, emoji: '😂', at: '2026-12-21T10:03:00Z' },
      { user: { id: 'd', name: 'Dev' }, emoji: '🎉', at: '2026-12-21T10:02:00Z' }
    ];
    const groups = groupReactions(people, 'me');
    assert.deepEqual(
      groups.map((g) => [g.emoji, g.people.map((p) => p.user.id)]),
      [
        ['😂', ['me', 'c']],
        ['❤️', ['a', 'b']],
        ['🎉', ['d']]
      ]
    );
    assert.deepEqual(groupReactions([], 'me'), []);
    // Without a reaction of yours: most used first, ties in the order they came.
    assert.deepEqual(
      groupReactions(people.slice(1), 'me').map((g) => g.emoji),
      ['❤️', '😂', '🎉']
    );
  });

  test('Message info refreshes at most once every two seconds: the first change at once, a burst folded into one', () => {
    assert.equal(INFO_REFRESH_MS, 2000);
    let clock = 0;
    const timers = [];
    const runs = [];
    const refresher = infoRefresher(() => runs.push(clock), {
      now: () => clock,
      setTimer: (fn, ms) => timers.push({ fn, at: clock + ms }) && timers.length,
      clearTimer: (id) => (timers[id - 1] = null)
    });
    const advance = (ms) => {
      clock += ms;
      timers.forEach((t, i) => t && t.at <= clock && ((timers[i] = null), t.fn()));
    };
    refresher.poke();
    assert.deepEqual(runs, [0], 'the first change shows at once');
    refresher.poke();
    advance(500);
    refresher.poke();
    refresher.poke();
    assert.deepEqual(runs, [0], 'nothing more inside the two seconds');
    advance(1500);
    assert.deepEqual(runs, [0, 2000], 'the burst is one refresh, two seconds after the last');
    advance(5000);
    refresher.poke();
    assert.deepEqual(runs, [0, 2000, 7000], 'quiet for a while: at once again');
    refresher.poke();
    refresher.cancel();
    advance(5000);
    assert.deepEqual(runs, [0, 2000, 7000], 'closed: the waiting one never runs');
  });
}
