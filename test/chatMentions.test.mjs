// Drift guard: lib/chatMentions.js and lib/useMentionPeople.js are copies of the
// app's mobile/src/lib/mentions.js and useMentionPeople.js. The app's own cases
// (mobile/test/mentions.test.mjs) run against both copies, so the two can't
// drift apart unnoticed. Change both files together, and copy new app cases here.
// Also: names match as the chat server matches them, and lib/chatDraft.js.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as website from '../lib/chatMentions.js';
import * as app from '../mobile/src/lib/mentions.js';
import * as server from '../chat-server/src/mentions.js';
import { createDraftStore, putBack } from '../lib/chatDraft.js';

const IMPLEMENTATIONS = [
  ['website', website],
  ['app', app]
];

nodeTest('the website files are the app files, byte for byte, under their 3-line headers', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const copy = (path) => read(path).split('\n').slice(3).join('\n');
  assert.equal(copy('../lib/chatMentions.js'), read('../mobile/src/lib/mentions.js'));
  assert.equal(copy('../lib/useMentionPeople.js').replace("'./chatMentions'", "'./mentions'"), read('../mobile/src/lib/useMentionPeople.js'));
});

nodeTest('names are matched as the chat server matches them', () => {
  const people = [
    { id: '1', name: 'Alfie', handle: 'zed' },
    { id: '2', name: 'Jean-Luc', handle: null },
    { id: '3', name: 'José Álvarez', handle: 'pepe' },
    { id: '4', name: 'Leo L', handle: 'manchester.gents' },
    { id: '5', name: 'Zoë  Ann', handle: 'al_z' }
  ];
  assert.equal(website.MAX_CANDIDATES, server.MAX_CANDIDATES);
  for (const q of ['', 'a', 'AL', 'ál', 'jean l', 'jean-l', 'luc', 'manch', 'zoe a', 'l', 'é', 'xx', ' ']) {
    assert.equal(website.foldName(q), server.foldName(q));
    assert.deepEqual(website.matching(people, q), server.pickCandidates(people, q), `“${q}”`);
  }
});

nodeTest('what the message box makes, the chat server keeps', () => {
  const typed = website.changeDraft(website.EMPTY_DRAFT, ' 🥃 @', [5]);
  const draft = website.insertMention(typed, { start: 4, caret: 5 }, { id: 'sam', name: 'Sam Jones' });
  const { body, mentions } = website.trimDraft(draft);
  assert.deepEqual(server.readMentions(mentions, body), mentions);
  assert.deepEqual(website.mentionParts(body, mentions), [{ text: '🥃 ' }, { text: '@Sam Jones', userId: 'sam' }]);
});

nodeTest('the draft store tells only those listening, and only of changes', () => {
  const store = createDraftStore();
  let heard = 0;
  const off = store.subscribe(() => {
    heard += 1;
  });
  assert.equal(store.get(), website.EMPTY_DRAFT);
  const draft = { text: 'Hi', mentions: [] };
  store.set(draft);
  store.set(draft);
  assert.equal(store.get(), draft);
  assert.equal(heard, 1);
  off();
  store.set(website.EMPTY_DRAFT);
  assert.equal(heard, 1);
});

nodeTest('a caption that couldn’t be sent goes back before what’s been typed since', () => {
  const caption = { text: 'With @Sam', mentions: [{ userId: 'sam', offset: 5, length: 4 }] };
  const since = { text: '@Olly?', mentions: [{ userId: 'olly', offset: 0, length: 5 }] };
  assert.equal(putBack(caption, website.EMPTY_DRAFT), caption);
  assert.equal(putBack(website.EMPTY_DRAFT, since), since);
  const both = putBack(caption, since);
  assert.equal(both.text, 'With @Sam\n@Olly?');
  assert.deepEqual(both.mentions.map((m) => both.text.slice(m.offset, m.offset + m.length)), ['@Sam', '@Olly']);
});

const SAM = { id: 'sam', name: 'Sam Jones', handle: 'samj' };
const OTHER_SAM = { id: 'sam2', name: 'Sam Jones', handle: null };
const OLLY = { id: 'olly', name: 'Olly', handle: 'olly' };

for (const [where, lib] of IMPLEMENTATIONS) {
  const test = (title, fn) => nodeTest(`${where}: ${title}`, fn);
  const {
    applyMuted,
    canMention,
    caretGuesses,
    changeDraft,
    draftOf,
    EMPTY_DRAFT,
    insertMention,
    isWaiting,
    knownAnswer,
    matching,
    mentionParts,
    mentionQuery,
    mentionsMember,
    pickerSays,
    roomStates,
    sameMentions,
    trimDraft
  } = lib;

  const plain = (text) => ({ text, mentions: [] });
  const words = ({ text, mentions }) => mentions.map((m) => [m.userId, text.slice(m.offset, m.offset + m.length)]);
  // Types "@", picks someone: as the message box does, at the end of the text.
  const pick = (draft, person) => {
    const typed = changeDraft(draft, `${draft.text}@`, [draft.text.length + 1]);
    const query = mentionQuery(typed, typed.text.length);
    return insertMention(typed, { start: query.start, caret: typed.text.length }, person);
  };

  test('the picker opens on "@" at the start of a word, with what’s typed after it', () => {
    assert.deepEqual(mentionQuery(plain('@'), 1), { start: 0, query: '' });
    assert.deepEqual(mentionQuery(plain('hi @al'), 6), { start: 3, query: 'al' });
    assert.deepEqual(mentionQuery(plain('hi @al there'), 5), { start: 3, query: 'a' }, 'up to the caret');
    assert.deepEqual(mentionQuery(plain('(@al'), 4), { start: 1, query: 'al' });
    assert.deepEqual(mentionQuery(plain('🥃@al'), 5), { start: 2, query: 'al' }, 'an emoji isn’t a word');
    assert.deepEqual(mentionQuery(plain('\n@sam jo'), 8), { start: 1, query: 'sam jo' }, 'full names');
    assert.equal(mentionQuery(plain('leo@example'), 11), null, 'an email address');
    assert.equal(mentionQuery(plain('site.com/@leo'), 13), null, 'a link');
    assert.equal(mentionQuery(plain('é@leo'), 5), null);
    assert.equal(mentionQuery(plain('hi @al'), 3), null, 'the caret is before it');
    assert.equal(mentionQuery(plain('@ hello'), 7), null);
    assert.equal(mentionQuery(plain('@al\nmore'), 8), null);
    assert.equal(mentionQuery(plain(`@${'a'.repeat(60)}`), 61), null);
    assert.equal(mentionQuery(plain('hello'), 5), null);
    assert.equal(mentionQuery(plain('@al'), null), null, 'a selection, not a caret');
  });

  test('choosing someone puts in "@Display Name " and records it', () => {
    const draft = insertMention(plain('hi @sa'), { start: 3, caret: 6 }, SAM);
    assert.deepEqual(draft, { text: 'hi @Sam Jones ', mentions: [{ userId: 'sam', offset: 3, length: 10 }], caret: 14 });
    assert.equal(mentionQuery(draft, 13), null, 'the picker doesn’t open on a mention');
    assert.equal(mentionQuery(draft, 14), null);
    const middle = insertMention(plain('hi @sa there'), { start: 3, caret: 6 }, SAM);
    assert.equal(middle.text, 'hi @Sam Jones there', 'not two spaces');
    assert.equal(middle.caret, 14);
    assert.equal(insertMention(plain('@\nmore'), { start: 0, caret: 1 }, SAM).text, '@Sam Jones \nmore');
    assert.equal(insertMention(plain('@'), { start: 0, caret: 1 }, { id: 'x', name: ' Al\n Fie ' }).text, '@Al Fie ');
    assert.equal(insertMention(plain('hi @sa'), { start: 3, caret: 6 }, SAM, 10), null, 'too long to send');
  });

  test('a mention put in before another moves it', () => {
    const one = pick(plain('and '), SAM);
    const before = changeDraft(one, `@${one.text}`, [1]);
    const both = insertMention(before, { start: 0, caret: 1 }, OLLY);
    assert.equal(both.text, '@Olly and @Sam Jones ');
    assert.deepEqual(words(both), [
      ['olly', '@Olly'],
      ['sam', '@Sam Jones']
    ]);
  });

  test('offsets are UTF-16 units and follow the text around them', () => {
    let draft = pick(plain('👨‍👩‍👧 '), SAM);
    assert.equal(draft.mentions[0].offset, 9);
    draft = changeDraft(draft, `🥃${draft.text}`, [2]);
    assert.deepEqual(words(draft), [['sam', '@Sam Jones']]);
    draft = changeDraft(draft, `${draft.text}pint?`, [draft.text.length + 5]);
    assert.deepEqual(words(draft), [['sam', '@Sam Jones']]);
    draft = changeDraft(draft, draft.text.slice(2), [0]);
    assert.equal(draft.mentions[0].offset, 9);
    assert.equal(draft.adjusted, false);
  });

  test('backspacing into a mention takes all of it', () => {
    const draft = changeDraft(pick(plain('hi '), SAM), 'hi @Sam Jones', [13]);
    assert.deepEqual(words(draft), [['sam', '@Sam Jones']], 'the space after it isn’t part of it');
    const gone = changeDraft(draft, 'hi @Sam Jone', [12]);
    assert.deepEqual(gone, { text: 'hi ', mentions: [], caret: 3, adjusted: true });
    // In the middle of the text: what's around it stays.
    const middle = changeDraft({ text: 'hi @Sam Jones there', mentions: draft.mentions }, 'hi @Sam Jone there', [12]);
    assert.deepEqual(middle, { text: 'hi  there', mentions: [], caret: 3, adjusted: true });
    // Without knowing where the caret is.
    assert.equal(changeDraft(draft, 'hi @Sam Jone').text, 'hi ');
  });

  test('deleting a selection takes every mention it touches, and no other', () => {
    const text = 'a @Sam Jones b @Olly c @Olly d';
    const mentions = [
      { userId: 'sam', offset: 2, length: 10 },
      { userId: 'olly', offset: 15, length: 5 },
      { userId: 'olly', offset: 23, length: 5 }
    ];
    const next = changeDraft({ text, mentions }, text.slice(0, 7) + text.slice(17), [7]);
    assert.equal(next.text, 'a  c @Olly d');
    assert.deepEqual(words(next), [['olly', '@Olly']]);
    assert.equal(next.mentions[0].offset, 5);
    assert.deepEqual(changeDraft({ text, mentions }, ''), { text: '', mentions: [], caret: 0, adjusted: false });
  });

  test('typing or pasting over part of a mention leaves plain text; typing beside it doesn’t touch it', () => {
    const draft = { text: '@Sam Jones', mentions: [{ userId: 'sam', offset: 0, length: 10 }] };
    assert.deepEqual(changeDraft(draft, '@Sam xJones', [6]), { text: '@Sam xJones', mentions: [], caret: 6, adjusted: false });
    assert.deepEqual(changeDraft(draft, '@Sam Smith', [10]).mentions, []);
    assert.deepEqual(words(changeDraft(draft, '@Sam Joness', [11])), [['sam', '@Sam Jones']]);
    assert.deepEqual(words(changeDraft(draft, 'x@Sam Jones', [1])), [['sam', '@Sam Jones']]);
    assert.deepEqual(changeDraft(draft, '@Sam Jones', [4]).mentions, draft.mentions, 'the same text again changes nothing');
  });

  test('two people with the same name: the caret says which one was deleted', () => {
    const both = pick(pick(EMPTY_DRAFT, SAM), OTHER_SAM);
    assert.deepEqual(both.mentions.map((m) => m.userId), ['sam', 'sam2']);
    const one = '@Sam Jones ';
    assert.deepEqual(changeDraft(both, one, [0]).mentions, [{ userId: 'sam2', offset: 0, length: 10 }], 'the first');
    assert.deepEqual(changeDraft(both, one, [11]).mentions, [{ userId: 'sam', offset: 0, length: 10 }], 'the second');
    // The app: the last selection heard of, from before the change or after it.
    const guess = (selection) => changeDraft(both, one, caretGuesses(selection, both.text, one)).mentions[0].userId;
    assert.equal(guess({ start: 0, end: 11 }), 'sam2');
    assert.equal(guess({ start: 0, end: 0 }), 'sam2');
    assert.equal(guess({ start: 11, end: 22 }), 'sam');
  });

  test('the text field may say where the cursor went before or after what was typed (Android, iOS)', () => {
    const text = 'hi @Sam ok';
    const mentions = [{ userId: 'sam', offset: 3, length: 4 }];
    const change = (next, end) => changeDraft({ text, mentions }, next, caretGuesses({ start: end, end }, text, next));
    // [what it became, the cursor before, the cursor after, where the mention is now]
    for (const [next, before, after, offset] of [
      ['hi X@Sam ok', 3, 4, 4],
      ['hi @SamX ok', 7, 8, 3],
      ['Xhi @Sam ok', 0, 1, 4],
      ['hi @Sam okX', 10, 11, 3],
      ['hi yes @Sam ok', 3, 7, 7],
      ['hi@Sam ok', 3, 2, 2],
      ['hi @Samok', 8, 7, 3]
    ]) {
      for (const end of [before, after]) {
        const draft = change(next, end);
        assert.deepEqual(draft.mentions, [{ userId: 'sam', offset, length: 4 }], `“${next}”, told ${end}`);
        assert.equal(draft.text, next);
      }
    }
    for (const end of [7, 6]) assert.deepEqual(change('hi @Sa ok', end), { text: 'hi  ok', mentions: [], caret: 3, adjusted: true }, `backspace, told ${end}`);
    for (const end of [5, 6]) assert.deepEqual(change('hi @SXam ok', end).mentions, [], `typed inside, told ${end}`);
  });

  test('any run of edits keeps every mention on its own words', () => {
    let seed = 7;
    const random = (n) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const bits = ['a', ' ', 'mm', '🥃', '@', 'Sam Jones', '\n', ''];
    let draft = EMPTY_DRAFT;
    for (let i = 0; i < 3000; i += 1) {
      if (random(4) === 0) {
        const at = random(draft.text.length + 1);
        const typed = changeDraft(draft, `${draft.text.slice(0, at)}@${draft.text.slice(at)}`, [at + 1]);
        const query = mentionQuery(typed, at + 1);
        draft = query ? insertMention(typed, { start: query.start, caret: at + 1 }, [SAM, OTHER_SAM, OLLY][random(3)]) : typed;
      } else {
        const from = random(draft.text.length + 1);
        const to = Math.min(draft.text.length, from + random(6));
        const bit = bits[random(bits.length)];
        const carets = random(2) ? [from + bit.length] : [];
        draft = changeDraft(draft, draft.text.slice(0, from) + bit + draft.text.slice(to), carets);
      }
      for (const [id, slice] of words(draft)) assert.equal(slice, id === 'olly' ? '@Olly' : '@Sam Jones', `step ${i}`);
      if (draft.text.length > 300) draft = EMPTY_DRAFT;
    }
  });

  test('trimDraft trims as the server does, offsets included', () => {
    const draft = pick(plain(' \n '), SAM);
    assert.deepEqual(trimDraft(draft), { body: '@Sam Jones', mentions: [{ userId: 'sam', offset: 0, length: 10 }] });
    assert.deepEqual(trimDraft(plain('  ')), { body: '', mentions: [] });
  });

  test('a bubble’s words are cut at its mentions; anything that doesn’t fit is plain text', () => {
    const body = '🥃 @Sam Jones, @Olly!';
    const mentions = [
      { userId: 'sam', offset: 3, length: 10 },
      { userId: 'olly', offset: 15, length: 5 }
    ];
    assert.deepEqual(mentionParts(body, mentions), [
      { text: '🥃 ' },
      { text: '@Sam Jones', userId: 'sam' },
      { text: ', ' },
      { text: '@Olly', userId: 'olly' },
      { text: '!' }
    ]);
    for (const none of [undefined, null, [], 'x', [{ userId: 'sam', offset: 0, length: 3 }], [{ userId: 'sam', offset: 15, length: 50 }]]) {
      assert.deepEqual(mentionParts(body, none), [{ text: body }]);
    }
    assert.deepEqual(mentionParts(null, mentions), []);
    assert.deepEqual(draftOf({ body, mentions }), { text: body, mentions });
    assert.deepEqual(draftOf({ body: null }), EMPTY_DRAFT);
    assert.equal(mentionsMember({ mentions }, 'olly'), true);
    assert.equal(mentionsMember({ mentions, deleted: true }, 'olly'), false);
    assert.equal(mentionsMember({}, 'olly'), false);
    assert.equal(sameMentions(mentions, mentions.map((m) => ({ ...m }))), true);
    assert.equal(sameMentions(undefined, []), true);
    assert.equal(sameMentions(mentions, []), false);
  });

  test('answers already here are narrowed without asking again', () => {
    const answers = new Map([['', [SAM, OLLY]]]);
    assert.deepEqual(knownAnswer(answers, 'SÁM'), [SAM], 'fewer than 8 is everyone');
    assert.deepEqual(knownAnswer(answers, 'jones'), [SAM]);
    assert.deepEqual(knownAnswer(answers, 'zzz'), []);
    const full = new Map([['', Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, name: `Al ${i}`, handle: null }))]]);
    assert.equal(knownAnswer(full, 's'), null, 'a full list may leave people out');
    full.set('s', []);
    assert.deepEqual(knownAnswer(full, 'sa'), []);
    assert.deepEqual(matching([SAM, OLLY], 'samj'), [SAM], 'by handle');
    assert.equal(pickerSays([]), '');
    assert.equal(pickerSays([OLLY]), '1 person to mention: Olly');
    assert.equal(pickerSays([SAM, OLLY]), '2 people to mention: Sam Jones, Olly');
  });

  test('the chat list: muted chats wait for you only when you’re mentioned', () => {
    assert.equal(isWaiting({ unread: 2, muted: false }), true);
    assert.equal(isWaiting({ unread: 2, muted: true }), false);
    assert.equal(isWaiting({ unread: 2, muted: true, unreadMentions: 1 }), true);
    assert.equal(isWaiting({ unread: 0 }), false);
    assert.deepEqual(roomStates({ unread: 2, unreadMentions: 1, muted: true }), ['2 unread', 'you were mentioned', 'muted']);
    assert.deepEqual(roomStates({ unread: 0, muted: false }), []);
    const rooms = [{ id: 'a', muted: false }, { id: 'b' }];
    assert.deepEqual(applyMuted(rooms, { roomId: 'a', muted: true }), [{ id: 'a', muted: true }, { id: 'b' }]);
    assert.equal(applyMuted(rooms, { roomId: 'b', muted: false }), rooms, 'nothing changed: the same list');
    assert.equal(canMention('GROUP') && canMention('EVENT') && canMention('COMMUNITY'), true);
    assert.equal(canMention('DIRECT') || canMention(undefined), false);
  });
}
