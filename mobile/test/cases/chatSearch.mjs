// The cases for chatSearch.js, run on the app's copy (../chatWindow.test.mjs)
// and on the website's (test/chatSearch.test.mjs at the repo's root).
import assert from 'node:assert/strict';

export function chatSearchCases(lib, test) {
  const { ChatSearch, countLine, MAX_QUERY, searchError, senderName, snippetParts, TYPING_PAUSE_MS } = lib;
  const words = (parts) => parts.map((p) => (p.hit ? `[${p.text}]` : p.text)).join('');

  test('snippetParts marks every match, in any case, on one line', () => {
    assert.equal(words(snippetParts('Pint at\n\nThe Lodge? A PINT!', 'pint')), '[Pint] at The Lodge? A [PINT]!');
    assert.equal(words(snippetParts('Don’t stop', "don't")), '[Don’t] stop');
    assert.equal(words(snippetParts('100% (wool) [a-z] \\ /', '(wool) [')), '100% [(wool) []a-z] \\ /');
    assert.equal(words(snippetParts('Café', 'cafe\u0301')), '[Café]');
    assert.equal(words(snippetParts('Nothing here', 'xyz')), 'Nothing here');
    assert.deepEqual(snippetParts(null, 'xyz'), []);
    assert.equal(words(snippetParts('As it is', '')), 'As it is');
  });

  test('a match far into a long message shows a little of what’s before it', () => {
    const long = `${'word '.repeat(60)}the needle ${'more '.repeat(100)}`;
    const shown = words(snippetParts(long, 'needle'));
    assert.match(shown, /^…word word .{0,40}\[needle\] more/);
    assert.ok(shown.length < 220);
    assert.ok(shown.endsWith('…'));
    assert.match(words(snippetParts(`${'🥃'.repeat(100)}needle`, 'needle')), /^…\[needle\]$/);
  });

  test('who sent it, how many, and what went wrong, in words', () => {
    assert.equal(senderName({ sender: { id: 'a', name: 'Alex' } }, 'a'), 'You');
    assert.equal(senderName({ sender: { id: 'a', name: 'Alex' } }, 'b'), 'Alex');
    assert.equal(senderName({ sender: null }, 'b'), 'Former member');
    assert.equal(countLine({ results: [], more: false }), 'No messages found');
    assert.equal(countLine({ results: [1], more: false }), '1 message found');
    assert.equal(countLine({ results: [1, 2], more: true }), 'The latest 2 messages found');
    assert.equal(searchError({ code: 'disconnected' }).offline, true);
    assert.equal(searchError({ code: 'unknown_type' }).title, 'Search isn’t available yet');
    assert.equal(searchError(new Error('SELECT')).title, 'Couldn’t search');
  });

  // A search whose timer and answers go off when told to.
  function rig() {
    const asked = [];
    let timer = null;
    const search = new ChatSearch({
      ask: (q, before) => new Promise((resolve, reject) => asked.push({ q, before, resolve, reject })),
      setTimer: (fn, ms) => (timer = { fn, ms }),
      clearTimer: (t) => {
        if (t === timer) timer = null;
      }
    });
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    return {
      search,
      asked,
      waiting: () => timer?.ms ?? null,
      pause: () => {
        const due = timer;
        timer = null;
        due?.fn();
      },
      answer: async (i, ids, more = false) => {
        asked[i].resolve({ results: ids.map((id) => ({ id, sender: { id: 'sam' } })), more });
        await settle();
      },
      fail: async (i, code) => {
        asked[i].reject(Object.assign(new Error('no'), { code }));
        await settle();
      },
      found: () => search.state.results.map((m) => m.id)
    };
  }

  test('typing waits for a pause; under two characters nothing is asked', () => {
    const r = rig();
    r.search.type('p');
    r.search.type(' p ');
    assert.deepEqual([r.waiting(), r.search.state.status], [null, 'idle']);
    r.search.type('pi');
    r.search.type('pin');
    assert.equal(r.waiting(), TYPING_PAUSE_MS);
    assert.equal(r.search.state.status, 'loading');
    r.pause();
    assert.deepEqual(r.asked.map((a) => a.q), ['pin']);
    r.search.type('pin ');
    assert.equal(r.waiting(), null, 'the same words aren’t asked again');
    r.search.type('x'.repeat(500));
    r.pause();
    assert.equal(r.asked[1].q.length, MAX_QUERY);
  });

  test('a late answer is dropped; the last results stay while new ones load', async () => {
    const r = rig();
    r.search.type('pi');
    r.pause();
    r.search.type('pint');
    await r.answer(0, ['old']);
    assert.deepEqual([r.search.state.status, r.found()], ['loading', []]);
    r.pause();
    await r.answer(1, ['b', 'a']);
    assert.deepEqual([r.search.state.status, r.search.state.foundFor, r.found()], ['done', 'pint', ['b', 'a']]);
    r.search.type('pints');
    assert.deepEqual([r.search.state.status, r.search.state.foundFor, r.found()], ['loading', 'pint', ['b', 'a']]);
    r.search.type('');
    assert.deepEqual([r.search.state.status, r.found(), r.waiting()], ['idle', [], null]);
  });

  test('more load one page at a time, after the last one, without repeats', async () => {
    const r = rig();
    r.search.type('pint');
    r.pause();
    await r.answer(0, ['d', 'c'], true);
    r.search.loadMore();
    r.search.loadMore();
    assert.equal(r.asked.length, 2);
    assert.deepEqual([r.asked[1].before, r.search.state.loadingMore], ['c', true]);
    await r.answer(1, ['c', 'b'], false);
    assert.deepEqual([r.found(), r.search.state.more, r.search.state.loadingMore], [['d', 'c', 'b'], false, false]);
    r.search.loadMore();
    assert.equal(r.asked.length, 2);
  });

  test('a page for words since changed isn’t added', async () => {
    const r = rig();
    r.search.type('pint');
    r.pause();
    await r.answer(0, ['d', 'c'], true);
    r.search.loadMore();
    r.search.type('pinot');
    r.pause();
    await r.answer(1, ['b']);
    await r.answer(2, ['z']);
    assert.deepEqual([r.found(), r.search.state.loadingMore], [['z'], false]);
  });

  test('offline says so, and asks again once back; other failures wait to be asked', async () => {
    const r = rig();
    r.search.type('pint');
    r.pause();
    await r.fail(0, 'disconnected');
    assert.deepEqual([r.search.state.status, r.search.state.error.title], ['error', 'You’re offline']);
    r.search.online();
    assert.equal(r.search.state.status, 'loading');
    await r.fail(1, 'timeout');
    r.search.online();
    assert.equal(r.asked.length, 2);
    r.search.retry();
    await r.answer(2, ['b', 'a'], true);
    assert.deepEqual(r.found(), ['b', 'a']);
    // Loading more failed: what's found stays, and the list doesn't keep asking.
    r.search.loadMore();
    await r.fail(3, 'timeout');
    assert.deepEqual([r.search.state.status, r.found(), Boolean(r.search.state.error)], ['done', ['b', 'a'], true]);
    r.search.loadMore();
    assert.equal(r.asked.length, 4);
    r.search.retry();
    assert.deepEqual([r.asked.length, r.asked[4].before], [5, 'a']);
  });

  test('deleted messages are taken out; closing forgets what’s on its way', async () => {
    const r = rig();
    let told = 0;
    const off = r.search.subscribe(() => (told += 1));
    r.search.type('pint');
    r.pause();
    await r.answer(0, ['b', 'a'], true);
    const before = told;
    r.search.drop((m) => m.id === 'x');
    assert.equal(told, before);
    r.search.drop((m) => m.sender.id === 'sam');
    assert.deepEqual(r.found(), []);
    r.search.loadMore();
    assert.equal(r.asked[1].before, undefined, 'none left to page from: asked afresh');
    r.search.stop();
    await r.answer(1, ['c']);
    assert.deepEqual(r.found(), []);
    off();
  });
}
