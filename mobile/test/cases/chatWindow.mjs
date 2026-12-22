// The cases for chatWindow.js, run on the app's copy (../chatWindow.test.mjs)
// and on the website's (test/chatSearch.test.mjs at the repo's root).
import assert from 'node:assert/strict';

const at = (n) => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString();
const id = (n) => `m${String(n).padStart(5, '0')}`;
const msg = (n, extra = {}) => ({ id: id(n), createdAt: at(n), body: `Line ${n}`, clientId: null, ...extra });
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => msg(from + i));
const ids = (w) => w.messages.map((m) => m.id);
const span = (from, to) => range(from, to).map((m) => m.id);

// Deep-frozen inputs: any mutation throws.
const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
};

export function chatWindowCases(lib, test) {
  const { addNewer, addOlder, changeMessages, EMPTY_WINDOW, leave: goAway, openAround, openLatest, receive, refresh, refreshAround, rejoin } = lib;
  const page = (from, to, more = {}) => freeze({ messages: range(from, to), ...more });
  const latest = freeze(openLatest(EMPTY_WINDOW, page(951, 1000, { hasOlder: true })));
  const back = freeze(openAround(latest, page(75, 125, { hasOlder: true, hasNewer: true })));

  test('opening a chat shows its newest page; older servers go by a full page', () => {
    assert.deepEqual([latest.hasOlder, latest.hasNewer, latest.oldest, latest.newest], [true, false, { id: id(951), createdAt: at(951) }, { id: id(1000), createdAt: at(1000) }]);
    assert.equal(openLatest(EMPTY_WINDOW, page(1, 50)).hasOlder, true);
    assert.equal(openLatest(EMPTY_WINDOW, page(1, 49)).hasOlder, false);
    assert.equal(openLatest(EMPTY_WINDOW, page(1, 50, { hasOlder: false })).hasOlder, false);
    const empty = openLatest(EMPTY_WINDOW, { messages: [] });
    assert.deepEqual([empty.messages, empty.hasOlder, empty.oldest], [[], false, null]);
  });

  test('a jump far back replaces the list, and says so', () => {
    assert.deepEqual(ids(back), span(75, 125));
    assert.deepEqual([back.hasOlder, back.hasNewer], [true, true]);
    assert.equal(back.opened, latest.opened + 1);
  });

  test('a jump that meets what’s loaded joins it, and stays at the newest', () => {
    const w = openAround(latest, page(910, 960, { hasOlder: true, hasNewer: true }));
    assert.deepEqual(ids(w), span(910, 1000));
    assert.deepEqual([w.hasOlder, w.hasNewer, w.opened, w.oldest.id], [true, false, latest.opened, id(910)]);
    assert.equal(openAround(latest, page(900, 950, { hasOlder: true, hasNewer: true })).hasNewer, true, 'side by side but not known to meet: replaced');
  });

  test('from one jump to another: joined where they meet, either way', () => {
    const later = openAround(back, page(110, 160, { hasOlder: true, hasNewer: true }));
    assert.deepEqual(ids(later), span(75, 160));
    assert.deepEqual([later.oldest.id, later.newest.id, later.hasNewer], [id(75), id(160), true]);
    const earlier = openAround(back, page(1, 80, { hasOlder: false, hasNewer: true }));
    assert.deepEqual(ids(earlier), span(1, 125));
    assert.deepEqual([earlier.hasOlder, earlier.hasNewer, earlier.newest.id], [false, true, id(125)]);
    const within = openAround(back, page(90, 100, { hasOlder: true, hasNewer: true }));
    assert.deepEqual([within.messages.length, within.oldest.id, within.newest.id], [51, id(75), id(125)]);
  });

  test('scrolling both ways from a jump loads the rest, with no gap', () => {
    let w = back;
    w = addOlder(w, page(25, 74, { hasOlder: true }), w.oldest);
    w = addOlder(w, page(1, 24, { hasOlder: false }), w.oldest);
    for (let from = 126; w.hasNewer; from += 50) {
      const to = Math.min(from + 49, 1000);
      w = freeze(addNewer(w, page(from, to, { hasNewer: to < 1000 }), w.newest, w.breaks));
    }
    assert.deepEqual(ids(w), span(1, 1000));
    assert.equal(w.hasOlder, false);
    assert.equal(w.opened, back.opened);
  });

  test('live messages wait while the list is further back, and join in place at the end', () => {
    let w = receive(back, msg(1001));
    w = receive(w, msg(1002));
    assert.deepEqual(ids(w), span(75, 125));
    w = changeMessages(w, (list) => list.map((m) => (m.id === id(1001) ? { ...m, body: 'Edited' } : m)));
    // The page was read before the edit reached here.
    w = addNewer({ ...w, newest: { id: id(960), createdAt: at(960) }, messages: range(910, 960) }, page(961, 1001, { hasNewer: false }), { id: id(960), createdAt: at(960) }, w.breaks);
    assert.deepEqual(ids(w), span(910, 1002));
    assert.equal(w.messages.find((m) => m.id === id(1001)).body, 'Edited');
    assert.deepEqual(w.waiting, []);
    assert.deepEqual(ids(receive(w, msg(1003))).at(-1), id(1003));
  });

  test('your unsent message is kept through a jump, and is never shown twice', () => {
    const mine = { id: 'pending:c1', clientId: 'c1', createdAt: at(1001), body: 'Mine', status: 'pending' };
    let w = receive(latest, mine);
    w = openAround(w, page(75, 125, { hasOlder: true, hasNewer: true }));
    assert.ok(!ids(w).includes(mine.id));
    assert.deepEqual(w.waiting, [mine]);
    const back1 = openLatest(w, page(951, 1000, { hasOlder: true }));
    assert.equal(ids(back1).at(-1), mine.id);
    const sent = { ...msg(1001), clientId: 'c1' };
    // The page has it already, before `sent` arrives.
    const both = openLatest(w, freeze({ messages: [...range(952, 1000), sent], hasOlder: true }));
    assert.deepEqual(ids(both), span(952, 1001));
    assert.equal(receive(both, sent).messages.length, 50);
    // Or `sent` arrives first.
    const first = receive(w, sent);
    assert.deepEqual(first.waiting, [sent]);
    assert.deepEqual(ids(openLatest(first, page(951, 1001, { hasOlder: true }))), span(951, 1001));
  });

  test('your unsent message goes last, even with this device’s clock behind', () => {
    const mine = { id: 'pending:c1', clientId: 'c1', createdAt: at(500), body: 'Mine', status: 'pending' };
    const w = receive(latest, mine);
    assert.equal(ids(w).at(-1), mine.id);
    const sent = { ...msg(1002), clientId: 'c1' };
    assert.deepEqual(ids(receive(receive(w, msg(1001)), sent)), span(951, 1002));
  });

  test('back online: what was missed is merged in, unsent messages kept', () => {
    const failed = { id: 'pending:c2', clientId: 'c2', createdAt: at(1000), body: 'Failed', status: 'failed' };
    const w = rejoin(receive(latest, failed), page(981, 1030, { hasOlder: true }));
    assert.deepEqual(ids(w).filter((x) => x !== failed.id), span(951, 1030));
    assert.ok(ids(w).includes(failed.id));
    assert.deepEqual([w.breaks, w.opened, w.oldest.id], [latest.breaks + 1, latest.opened, id(951)]);
  });

  test('back online after missing more than a page: the newest is opened, not joined to with a gap', () => {
    const w = rejoin(latest, page(1101, 1150, { hasOlder: true }));
    assert.deepEqual(ids(w), span(1101, 1150));
    assert.deepEqual([w.hasOlder, w.hasNewer, w.opened], [true, false, latest.opened + 1]);
    // Even if a live message got here before the page did.
    const raced = rejoin(receive(goAway(latest), msg(1151)), page(1101, 1150, { hasOlder: true }));
    assert.deepEqual(ids(raced), span(1101, 1151));
    // Or is in the page as well.
    const both = rejoin(receive(goAway(latest), msg(1150)), page(1101, 1150, { hasOlder: true }));
    assert.deepEqual(ids(both), span(1101, 1150));
  });

  test('a jump answered while away doesn’t join a list that may have missed messages', () => {
    const away = receive(goAway(latest), msg(1200));
    const past = openAround(away, page(990, 1040, { hasOlder: true, hasNewer: false }));
    assert.deepEqual(ids(past), span(951, 1040));
    assert.deepEqual([past.hasNewer, past.waiting.map((m) => m.id)], [true, [id(1200)]]);
    assert.equal(openAround(away, page(1100, 1150, { hasOlder: true, hasNewer: true })).opened, latest.opened + 1);
    assert.equal(openAround(away, page(900, 960, { hasOlder: true, hasNewer: true })).hasNewer, false);
    assert.equal(goAway(away), away);
  });

  test('back online while further back: nothing is added, and “no more” from before isn’t believed', () => {
    const asked = back.breaks;
    const w = rejoin(back, page(1001, 1050, { hasOlder: true }));
    assert.deepEqual(ids(w), ids(back));
    const answered = addNewer(w, page(126, 130, { hasNewer: false }), w.newest, asked);
    assert.equal(answered.hasNewer, true);
    assert.equal(addNewer(answered, page(131, 135, { hasNewer: false }), answered.newest, answered.breaks).hasNewer, false);
    assert.equal(openLatest(w, page(1001, 1050), asked).hasNewer, true);
  });

  // Whatever happens to a message while you're away isn't heard here: the
  // server's copy, loaded later, is the one that counts.
  const changes = {
    deleted: { deleted: true, body: null },
    edited: { body: 'Edited', editedAt: at(1100) },
    'reacted to': { reactions: { total: 1, counts: [{ emoji: '🥃', count: 1 }], mine: null } }
  };
  for (const [what, change] of Object.entries(changes)) {
    test(`a waiting message ${what} while you’re away shows as it is now`, () => {
      const now = freeze({ messages: [...range(990, 1000), msg(1001, change), msg(1002)], hasOlder: true });
      const shown = (w) => w.messages.find((m) => m.id === id(1001));
      const waited = receive(back, msg(1001));
      // Further back, away and back again, then on to the newest.
      const joined = rejoin(goAway(waited), now);
      assert.deepEqual(shown(openLatest(joined, now)), msg(1001, change));
      // Or it came just after leaving.
      assert.deepEqual(shown(openLatest(rejoin(receive(goAway(back), msg(1001)), now), now)), msg(1001, change));
      // Or by scrolling down to it.
      const near = { ...joined, messages: range(940, 989), newest: { id: id(989), createdAt: at(989) } };
      const w = addNewer(near, { ...now, hasNewer: false }, near.newest, near.breaks);
      assert.deepEqual([ids(w), shown(w)], [span(940, 1002), msg(1001, change)]);
    });

    test(`a message on screen further back, ${what} while you were away, is refreshed`, () => {
      const joined = rejoin(goAway(back), page(951, 1000, { hasOlder: true }));
      const reply = freeze({ messages: [...range(80, 99), msg(100, change), ...range(101, 130)], hasOlder: true, hasNewer: true });
      const w = freeze(refresh(joined, reply, joined.messages));
      assert.deepEqual(w.messages.find((m) => m.id === id(100)), msg(100, change));
      // Only fresh copies: the run is as long as it was, and in its place.
      assert.deepEqual(ids(w), ids(back));
      assert.deepEqual([w.oldest, w.newest, w.hasOlder, w.hasNewer, w.opened, w.breaks], [joined.oldest, joined.newest, true, true, joined.opened, joined.breaks]);
    });
  }

  test('your unsent messages, and any sent since, are kept through being away further back', () => {
    const mine = { id: 'pending:c1', clientId: 'c1', createdAt: at(1005), body: 'Mine', status: 'pending' };
    const away = goAway(receive(receive(back, msg(1001)), mine));
    assert.deepEqual(away.waiting, [mine]);
    // 1003 is sent after the page is read, and gets here before it.
    const reply = page(953, 1002, { hasOlder: true });
    const w = rejoin(receive(away, msg(1003)), reply);
    assert.deepEqual(w.waiting.map((m) => m.id), [id(1003), mine.id]);
    assert.deepEqual(ids(openLatest(w, reply)), [...span(953, 1003), mine.id]);
  });

  test('a refresh doesn’t undo a change that came while it was on its way', () => {
    const asked = back.messages;
    const reply = page(75, 125, { hasOlder: true, hasNewer: true });
    const w = changeMessages(back, (list) => list.map((m) => (m.id === id(100) ? { ...m, deleted: true, body: null } : m)));
    const after = refresh(w, reply, asked);
    assert.equal(after.messages.find((m) => m.id === id(100)).deleted, true);
    assert.equal(after.messages.find((m) => m.id === id(101)), reply.messages[26]);
    assert.equal(refresh(back, page(1, 60), asked), back, 'none of them loaded: the same window');
  });

  test('what to refresh around: what’s in view, unless joining again has just brought it', () => {
    const reply = page(951, 1000, { hasOlder: true });
    const w = rejoin(goAway(back), reply);
    assert.equal(refreshAround(w, reply, id(80)), id(80));
    assert.equal(refreshAround(w, reply), id(100), 'not known: the middle of the list');
    assert.equal(refreshAround(w, reply, 'gone'), id(100));
    // At the newest: only once scrolled up past that page.
    const long = addOlder(latest, page(901, 950, { hasOlder: true }), latest.oldest);
    const again = rejoin(goAway(long), reply);
    assert.equal(refreshAround(again, reply, id(990)), null);
    assert.equal(refreshAround(again, reply, id(910)), id(910));
    assert.equal(refreshAround(rejoin(goAway(latest), reply), reply), null);
    assert.equal(refreshAround(EMPTY_WINDOW, { messages: [] }), null);
  });

  test('a page for a list that has since been replaced isn’t used', () => {
    assert.equal(addOlder(back, page(901, 950), latest.oldest), back);
    assert.equal(addNewer(latest, page(126, 175), back.newest, 0), latest);
  });

  test('nothing changed: the same window', () => {
    assert.equal(changeMessages(back, (list) => list), back);
    assert.equal(openAround(back, { messages: [] }), back);
    assert.equal(addNewer(goAway(back), { messages: [], hasNewer: false }, back.newest, back.breaks).hasNewer, true);
  });

  // Orders the simulation below once found.
  test('the newest page, asked for before a live message and a jump away, isn’t taken as the end', () => {
    // Asked for further back; the answer (up to 1000) is slow.
    const asked = back.breaks;
    let w = openLatest(back, page(951, 1000, { hasOlder: true }));
    w = receive(w, msg(1001));
    // A jump lets go of 1001, then the slow answer comes, then 1002.
    w = openAround(w, page(75, 125, { hasOlder: true, hasNewer: true }));
    w = openLatest(w, page(951, 1000, { hasOlder: true }), asked);
    w = receive(w, msg(1002));
    assert.deepEqual([ids(w), w.hasNewer], [span(951, 1000), true]);
    w = addNewer(w, page(1001, 1002, { hasNewer: false }), w.newest, w.breaks);
    assert.deepEqual([ids(w), w.hasNewer], [span(951, 1002), false]);
  });

  test('a message that waited since before the newest page isn’t put in front of it', () => {
    const w = receive(back, msg(1001));
    const newest = openLatest(w, page(1010, 1060, { hasOlder: true }));
    assert.deepEqual(ids(newest), span(1010, 1060));
    assert.deepEqual(ids(addOlder(newest, page(960, 1009, { hasOlder: true }), newest.oldest)), span(960, 1060));
  });

  test('a jump from the newest leaves what was loaded behind, not waiting', () => {
    assert.deepEqual(back.waiting, []);
    // Left, 6 missed, then a jump to just before them.
    const w = openAround(goAway(latest), page(1002, 1006, { hasOlder: true, hasNewer: false }));
    assert.deepEqual([ids(w), w.hasNewer], [span(1002, 1006), true]);
  });

  // A chat whose server, wires and member all do as they like: messages sent
  // live, jumps, pages asked for in any order and answered late, connections
  // dropped. Whatever happens, the list is one unbroken run of the chat, and
  // scrolling to each end shows all of it.
  test('any order of jumps, pages, live messages and lost connections leaves no gap', () => {
    // 33429 once lost a message (the case above).
    for (const seed of [...Array.from({ length: 300 }, (_, i) => i + 1), 33429]) {
      let state = seed * 2654435761;
      const random = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) | 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
      };
      let n = 60 + random(200);
      const server = range(1, n);
      const wire = []; // to the client: functions of the window. Live messages
      // come in order; an answer (`late`) can be overtaken by what follows it.
      const answer = (fn) => wire.push(Object.assign(fn, { late: random(4) }));
      let live = true;
      let left = 0;
      let w = EMPTY_WINDOW;
      const PAGE = 5 + random(20);
      const indexOf = (place) => server.findIndex((m) => m.id === place.id);
      const newestPage = () => ({ messages: server.slice(-PAGE), hasOlder: server.length > PAGE });
      const deliver = () => {
        if (!wire.length) return;
        const next = wire.shift();
        if (next.late && wire.length) {
          next.late -= 1;
          wire.splice(1, 0, next);
          return;
        }
        w = freeze(next(w));
        // While away (out of sight or offline), live messages past the sure
        // part of the list may follow a gap, until it's joined again.
        const sending = new Set([...w.messages, ...w.waiting].filter((m) => m.status).map((m) => id(Number(m.clientId.slice(1)))));
        const shown = w.messages.filter((m) => !m.status && (!w.away || w.hasNewer || m.id <= w.newest.id)).map((m) => m.id);
        if (!shown.length) return;
        const start = server.findIndex((m) => m.id === shown[0]);
        assert.deepEqual(shown, server.slice(start).map((m) => m.id).filter((x) => shown.includes(x) || !sending.has(x)).slice(0, shown.length), `seed ${seed}: a gap, or out of order`);
        if (!w.hasOlder) assert.equal(start, 0, `seed ${seed}: hidden older messages`);
      };
      const send = () => {
        n += 1;
        const m = msg(n);
        server.push(m);
        if (live) wire.push((now) => receive(now, m));
      };
      // Your own: shown (or held) at once, then confirmed.
      const post = () => {
        if (!live) return;
        n += 1;
        const m = msg(n, { clientId: `c${n}` });
        w = freeze(receive(w, { ...m, id: `pending:c${n}`, status: 'pending' }));
        server.push(m);
        answer((now) => receive(now, m));
      };
      const older = () => {
        const from = w.oldest;
        if (!w.hasOlder || !from) return;
        const end = indexOf(from);
        const reply = { messages: server.slice(Math.max(0, end - PAGE), end), hasOlder: end > PAGE };
        answer((now) => addOlder(now, reply, from));
      };
      const newer = () => {
        const from = w.newest;
        const { breaks } = w;
        if (!w.hasNewer) return;
        const start = indexOf(from) + 1;
        const reply = { messages: server.slice(start, start + PAGE), hasNewer: server.length > start + PAGE };
        answer((now) => addNewer(now, reply, from, breaks));
      };
      const around = () => {
        const { breaks } = w;
        const i = random(server.length);
        const reply = { messages: server.slice(Math.max(0, i - PAGE), i + PAGE + 1), hasOlder: i > PAGE, hasNewer: server.length > i + PAGE + 1 };
        answer((now) => openAround(now, reply, breaks));
      };
      const toNewest = () => {
        const { breaks } = w;
        const reply = newestPage();
        if (w.hasNewer) answer((now) => (now.hasNewer ? openLatest(now, reply, breaks) : now));
      };
      // Out of the room: nothing comes until it's joined again. Answers on
      // their way may still arrive after that (the app's `hide` and `show`).
      const leave = () => {
        live = false;
        left += 1;
        w = goAway(w);
      };
      const join = () => {
        if (live) return;
        live = true;
        const reply = newestPage();
        const times = left;
        // Left again since: the client doesn't pass it on (chatClient.js rejoin).
        answer((now) => (times === left ? rejoin(now, reply) : now));
      };
      const first = newestPage();
      wire.push((now) => openLatest(now, first));
      deliver();
      const steps = [send, send, post, older, newer, newer, around, toNewest, leave, join, deliver, deliver, deliver, deliver];
      for (let i = 0; i < 120; i += 1) steps[random(steps.length)]();
      join();
      while (wire.length) deliver();
      for (let i = 0; w.hasNewer || w.hasOlder; i += 1) {
        assert.ok(i < 500, `seed ${seed}: never reaches the ends`);
        newer();
        older();
        while (wire.length) deliver();
      }
      assert.deepEqual(w.messages.map((m) => m.id), server.map((m) => m.id), `seed ${seed}: all of it`);
      assert.deepEqual(w.waiting, []);
    }
  });
}
