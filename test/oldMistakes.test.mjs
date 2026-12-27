// The record of a photo that was locked by mistake is deleted two years after
// the photo went back, and never sooner (lib/oldMistakes.js). It can't be got
// back, so what has to stay is most of this.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';
import { atOnce } from './helpers/atOnce.mjs';

const { deleteOldMistakes, twoYearsBefore } = await load('lib/oldMistakes.js');
const { saveReference } = await load('lib/undoLock.js');
const { settled } = await load('lib/analytics/afterReply.js');
const { UNDER_18 } = await load('lib/reportReasons.js');
const check = (await load('app/api/internal/report-reminders/route.js')).POST;
const look = (await load('app/api/v1/admin/content-reports/[reportId]/photo/route.js')).GET;
const chatLook = (await load('app/api/admin/chat-reports/[reportId]/photo/route.js')).GET;
const reportsPage = (await load('app/api/v1/admin/reports/route.js')).GET;

const NOW = new Date('2028-12-27T12:00:00Z');
const TWO_YEARS = new Date('2026-12-27T12:00:00Z');
const MINUTE = 60 * 1000;
const over = new Date(TWO_YEARS - MINUTE);
const under = new Date(+TWO_YEARS + MINUTE);
const REFS = { CHAT: 'pinstripe:sent1', PROFILE: 'pinstripe:av2', GROUP: 'pinstripe:pic2' };

// A photo that was locked by mistake and went back at `at`, with its record.
async function mistake(id, { at = over, kind = 'PROFILE', photo = {}, record = {} } = {}) {
  await db.heldPhoto.create({ data: { id, kind, imageUrl: `${REFS[kind]}-${id}`, pastRefs: [`pinstripe:before-${id}`], keptRef: kind === 'CHAT' ? null : `pinstripe:kept-${id}`, targetId: kind === 'CHAT' ? null : 'sam', place: 'x', senderId: 'sam', senderName: 'Sam Marlow', reporterId: 'kit', reporterName: 'Kit Marlow', reason: UNDER_18, hiddenAt: at, releasedAt: at, unchecked: true, ...photo } });
  return again(id, { at, kind, record });
}
const again = (id, { at = over, kind = 'PROFILE', record = {} } = {}) =>
  db.undoneLock.create({ data: { heldPhotoId: id, kind, place: 'x', senderId: 'sam', senderName: 'Sam Marlow', lockedAt: new Date(at - MINUTE), reason: UNDER_18, reporterId: 'kit', reporterName: 'Kit Marlow', undoneAt: at, undoneById: 'boss', undoneByName: 'Graham Marlow', because: 'PERSON', told: 'They were 30.', putBack: true, reports: [], ...record } });
const left = () => db.undoneLock.rows.map((lock) => lock.heldPhotoId).sort();
const row = (table, id) => table.rows.find((each) => each.id === id);
const stays = async (why) => {
  const before = JSON.stringify(db.undoneLock.rows);
  assert.equal(await deleteOldMistakes(NOW), 0, why);
  assert.equal(JSON.stringify(db.undoneLock.rows), before, `${why}: nothing about it changed`);
};

beforeEach(async () => {
  await settled();
  reset();
  await db.user.create({ data: { id: 'boss', firstName: 'Graham', lastName: 'Marlow', email: 'boss@example.com', emailVerifiedAt: new Date(), role: 'ADMIN' } });
  cookie.admin = { user: { id: 'boss', name: 'Graham Marlow', role: 'ADMIN' } };
});

test('two years earlier, to the minute, and never less when there’s a 29 February', () => {
  const before = (at) => twoYearsBefore(new Date(at)).toISOString();
  assert.equal(before('2028-12-27T12:00:00Z'), '2026-12-27T12:00:00.000Z');
  assert.equal(before('2028-02-29T12:00:00Z'), '2026-02-28T12:00:00.000Z');
  assert.equal(before('2028-03-01T00:00:00Z'), '2026-03-01T00:00:00.000Z');
  assert.equal(before('2030-02-28T12:00:00Z'), '2028-02-28T12:00:00.000Z');
});

test('just over two years goes, just under stays, and so does one from exactly then', async () => {
  for (const kind of ['CHAT', 'PROFILE', 'GROUP']) {
    db.undoneLock.rows.length = db.heldPhoto.rows.length = 0;
    await mistake('old', { kind });
    await mistake('new', { kind, at: under });
    await mistake('then', { kind, at: TWO_YEARS });
    assert.equal(await deleteOldMistakes(NOW), 1, kind);
    assert.deepEqual(left(), ['new', 'then'], kind);
    assert.equal(await deleteOldMistakes(NOW), 0, 'and there’s nothing more to do');
  }
});

test('only that record goes: the photo’s own stays as it was, and says it was locked once', async () => {
  await mistake('old');
  const before = { ...row(db.heldPhoto, 'old') };
  await db.contentReport.create({ data: { id: 'r1', kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'old', reason: UNDER_18, status: 'DISMISSED' } });
  await deleteOldMistakes(NOW);
  assert.deepEqual(row(db.heldPhoto, 'old'), { ...before, wasLocked: true });
  assert.equal(db.contentReport.rows.length, 1);
});

test('never one that’s locked, however old', async () => {
  await mistake('again', { photo: { lockedAt: over, releasedAt: null } });
  await stays('locked again');
  await mistake('reported', { photo: { lockedAt: over, releasedAt: null, reportedAt: over, reference: 'IWF-1' } });
  await stays('and the authorities told');
  // Whatever else its record says.
  await mistake('odd', { photo: { lockedAt: over } });
  await stays('locked, and marked as showing');
  assert.ok(db.heldPhoto.rows.every((held) => !held.wasLocked), 'nor is the photo’s own record touched');
});

test('it was locked again, and that was a mistake too: both stay until the later one is two years old', async () => {
  await mistake('twice', { at: new Date('2026-12-01T12:00:00Z') });
  await again('twice', { at: under });
  await stays('the later one isn’t old enough');
  row(db.undoneLock, db.undoneLock.rows[1].id).undoneAt = over;
  assert.equal(await deleteOldMistakes(NOW), 2);
  assert.deepEqual(left(), []);
});

test('not while there’s an open report about it, by any address it has had', async () => {
  await mistake('p');
  await db.contentReport.create({ data: { id: 'r1', kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'p', reason: 'Someone’s privacy' } });
  await stays('a report about the picture');
  row(db.contentReport, 'r1').status = 'DISMISSED';
  assert.equal(await deleteOldMistakes(NOW), 1, 'dealt with');

  await mistake('c', { kind: 'CHAT' });
  for (const imageUrl of [row(db.heldPhoto, 'c').imageUrl, 'pinstripe:before-c']) {
    const report = await db.chatReport.create({ data: { reason: 'Spam or scam', message: { imageUrl } } });
    await stays(`a report about the message it’s in, at ${imageUrl}`);
    report.status = 'ACTIONED';
    row(db.chatReport, report.id).status = 'ACTIONED';
  }
  await db.chatReport.create({ data: { reason: 'Spam or scam', message: { imageUrl: 'pinstripe:another' } } });
  await db.contentReport.create({ data: { kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'another', reason: 'Spam or scam' } });
  assert.equal(await deleteOldMistakes(NOW), 1, 'a report about another photo is nothing to do with it');
});

test('not while the photo is still hidden: it never went back', async () => {
  await mistake('removed', { photo: { releasedAt: null, removedAt: over }, record: { putBack: false } });
  await mistake('waiting', { photo: { releasedAt: null }, record: { putBack: false } });
  await stays('hidden');
  // An admin puts it back later: two years from then.
  Object.assign(row(db.heldPhoto, 'waiting'), { releasedAt: under });
  await stays('it only went back just under two years ago');
  row(db.heldPhoto, 'waiting').releasedAt = over;
  assert.equal(await deleteOldMistakes(NOW), 1);
  assert.deepEqual(left(), ['removed']);
});

test('put back, and dealt with again since for something else: still two years from the mistake', async () => {
  await mistake('back', { photo: { releasedAt: under, unchecked: false } });
  // An admin removed this one for good after another report, now closed.
  await mistake('removed', { photo: { releasedAt: null, removedAt: under, unchecked: false } });
  await db.contentReport.create({ data: { kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'removed', reason: 'Someone’s privacy', status: 'ACTIONED' } });
  assert.equal(await deleteOldMistakes(NOW), 2);
});

test('no record of the photo to go by: it stays', async () => {
  await again('gone');
  await stays('nothing says it isn’t locked');
});

test('afterwards nobody can look at the photo, and a reference saved from a very old page still locks it', async () => {
  await mistake('p', { photo: { releasedAt: over } });
  await mistake('c', { kind: 'CHAT' });
  await deleteOldMistakes(NOW);
  assert.deepEqual(left(), []);
  // Each is reported for something else, and hidden.
  Object.assign(row(db.heldPhoto, 'p'), { releasedAt: null });
  Object.assign(row(db.heldPhoto, 'c'), { releasedAt: null });
  await db.contentReport.create({ data: { id: 'r1', kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'p', reason: 'Someone’s privacy' } });
  const message = { id: 'm1', kind: 'IMAGE', imageUrl: row(db.heldPhoto, 'c').imageUrl, room: { kind: 'COMMUNITY' }, edits: [], reports: [] };
  await db.chatReport.create({ data: { id: 'c1', messageId: 'm1', message, reason: 'Spam or scam' } });
  assert.equal((await look(new Request('https://x/', { headers: { authorization: `Bearer ${await appToken(row(db.user, 'boss'))}` } }), { params: Promise.resolve({ reportId: 'r1' }) })).status, 403);
  assert.equal((await chatLook(new Request('https://x/'), { params: Promise.resolve({ reportId: 'c1' }) })).status, 403);
  const { json } = await call(reportsPage, { method: 'GET', token: await appToken(row(db.user, 'boss')) });
  assert.deepEqual([json.contentReports[0].picture.canLook, json.items[0].message.canLook], [false, false]);

  assert.equal(await saveReference('p', 'IWF-1', { id: 'boss' }), true);
  assert.ok(row(db.heldPhoto, 'p').lockedAt && row(db.heldPhoto, 'p').reference === 'IWF-1');
});

test('locked again, or reported, at the very moment it’s to go: it only goes if that was first', async () => {
  const seconds = {
    locked: async () => Object.assign(row(db.heldPhoto, 'p'), { lockedAt: NOW, releasedAt: null }),
    reported: async () => {
      await db.contentReport.create({ data: { kind: 'MEMBER', targetId: 'sam', heldPhotoId: 'p', reason: 'Someone’s privacy' } });
      Object.assign(row(db.heldPhoto, 'p'), { releasedAt: null });
    }
  };
  for (const [name, second] of Object.entries(seconds)) {
    const seen = new Set();
    const orders = await atOnce({
      db,
      arrange: async () => {
        for (const table of [db.undoneLock, db.heldPhoto, db.contentReport]) table.rows.length = 0;
        await mistake('p');
      },
      first: () => deleteOldMistakes(NOW),
      second,
      check: async ({ first, step }) => {
        assert.equal(left().length, first ? 0 : 1, `${name}, ${step}`);
        if (first) assert.equal(row(db.heldPhoto, 'p').wasLocked, true, `${name}, ${step}: that it was locked is still known`);
        seen.add(first);
      }
    });
    assert.ok(orders > 1 && seen.has(0), `${name}: it was in the way`);
  }
});

test('locked again, or hidden, between looking at it and deleting it: it stays', async () => {
  for (const change of [{ lockedAt: NOW }, { lockedAt: NOW, releasedAt: null }, { releasedAt: null }]) {
    db.undoneLock.rows.length = db.heldPhoto.rows.length = 0;
    await mistake('p');
    const plain = db.undoneLock.findMany;
    db.undoneLock.findMany = async (query) => {
      const found = await plain(query);
      if (query.where.heldPhotoId) Object.assign(row(db.heldPhoto, 'p'), change);
      return found;
    };
    try {
      assert.equal(await deleteOldMistakes(NOW), 0, Object.keys(change).join());
    } finally {
      db.undoneLock.findMany = plain;
    }
    assert.deepEqual(left(), ['p']);
  }
});

test('one that fails doesn’t hold up the others', async (t) => {
  t.mock.method(console, 'error', () => {});
  await mistake('bad');
  await mistake('good');
  const plain = db.heldPhoto.updateMany;
  db.heldPhoto.updateMany = async (query) => {
    if (query.where.id === 'bad') throw new Error('no');
    return plain(query);
  };
  try {
    assert.equal(await deleteOldMistakes(NOW), 1);
  } finally {
    db.heldPhoto.updateMany = plain;
  }
  assert.deepEqual(left(), ['bad']);
});

test('the check every few minutes does it, by the real date, and only for the chat server', async () => {
  const at = (ms) => new Date(twoYearsBefore(new Date()).getTime() + ms);
  await mistake('old', { at: at(-MINUTE) });
  await mistake('new', { at: at(MINUTE) });
  process.env.LINK_PREVIEW_SECRET = 's';
  const ask = async (secret) => {
    const res = await check(new Request('https://x/', { method: 'POST', headers: { authorization: `Bearer ${secret}` } }));
    await settled();
    return res.status;
  };
  assert.equal(await ask('wrong'), 401);
  assert.deepEqual(left(), ['new', 'old']);
  assert.equal(await ask('s'), 200);
  assert.deepEqual(left(), ['new']);
  delete process.env.LINK_PREVIEW_SECRET;
});
