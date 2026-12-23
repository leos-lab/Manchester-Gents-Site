// Who has blocked whom, as the website reads it: your own list
// (app/api/v1/me/blocks) and the two of you (lib/memberBlocks.js).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';

const { GET, ...others } = await load('app/api/v1/me/blocks/route.js');
const { blocksBetween } = await load('lib/memberBlocks.js');
beforeEach(reset);

const member = (extra = {}) => db.user.create({ data: { firstName: 'Alfie', emailVerifiedAt: new Date(), betaApprovedAt: new Date(), ...extra } });
const ask = async (user) => call(GET, { method: 'GET', token: user && (await appToken(user)) });

test('your blocks: only yours, never who has blocked you', async () => {
  const [me, bertie, cecil] = [await member(), await member(), await member()];
  await db.userBlock.create({ data: { blockerId: me.id, blockedId: bertie.id } });
  await db.userBlock.create({ data: { blockerId: cecil.id, blockedId: me.id } });
  const { status, json, headers } = await ask(me);
  assert.deepEqual([status, json], [200, { blocked: [bertie.id] }]);
  assert.equal(headers.get('cache-control'), 'no-store');
});

test('your blocks: signed in and confirmed members only, and nothing can be changed there', async () => {
  assert.equal((await ask(null)).status, 401);
  const { status, json } = await ask(await member({ emailVerifiedAt: null }));
  assert.deepEqual([status, json.code], [403, 'email_unverified']);
  assert.deepEqual(Object.keys(others).filter((name) => /^[A-Z]+$/.test(name)), []);
});

test('the two of you: your own block shows, whoever else has blocked whom', async () => {
  const between = (rows) => blocksBetween({ userBlock: { findMany: async () => rows } }, 'me', 'him');
  const mine = { blockerId: 'me' };
  const his = { blockerId: 'him' };
  assert.deepEqual(await between([]), { byMe: false, any: false });
  assert.deepEqual(await between([mine]), { byMe: true, any: true });
  assert.deepEqual(await between([his]), { byMe: false, any: true });
  // Both: this used to depend on which row the database gave first.
  assert.deepEqual(await between([his, mine]), { byMe: true, any: true });
  assert.deepEqual(await between([mine, his]), { byMe: true, any: true });
});

// The profile, on the website and as the app gets it, for each way round.
test('a member’s profile: your own block and Unblock, never that they’ve blocked you', async () => {
  const none = { findMany: async () => [], count: async () => 0 };
  Object.assign(db, { event: none, eventSignup: none });
  const [me, bertie] = [await member(), await member({ firstName: 'Bertie', whatsNewSeenAt: new Date() })];
  cookie.session = { user: { id: me.id, role: 'MEMBER', emailVerified: true } };
  const { default: MemberPage } = await load('app/members/[id]/page.js');
  const { GET: profile } = await load('app/api/v1/members/[userId]/route.js');
  const findMany = db.userBlock.findMany;
  const findFirst = db.user.findFirst;
  // The counts the app's profile asks for with the member.
  db.user.findFirst = async (query) => {
    const row = await findFirst({ where: query.where });
    return row && { ...row, _count: { eventsSignedUp: 0 } };
  };
  try {
    for (const [why, blockers, expected] of [
      ['nobody has', [], { message: true, blocked: false, button: 'Block Bertie' }],
      ['you have', [me.id], { message: false, blocked: true, button: 'Unblock Bertie' }],
      ['they have', [bertie.id], { message: false, blocked: false, button: 'Block Bertie' }],
      ['both have', [bertie.id, me.id], { message: false, blocked: true, button: 'Unblock Bertie' }]
    ]) {
      db.userBlock.findMany = async () => blockers.map((blockerId) => ({ blockerId }));
      const html = renderToStaticMarkup(await MemberPage({ params: Promise.resolve({ id: bertie.id }) }));
      const shown = { message: html.includes('Message Bertie'), blocked: html.includes('You’ve blocked Bertie.'), button: html.match(/>((?:Unb|B)lock Bertie)</)?.[1] };
      assert.deepEqual(shown, expected, why);
      const { json } = await call(profile, { method: 'GET', token: await appToken(me), params: { userId: bertie.id } });
      assert.deepEqual([json.member.canMessage, json.member.blockedByMe], [expected.message, expected.blocked], `${why}, in the app`);
    }
    // Not on the new app or website yet: no Message button, and it says why.
    db.userBlock.findMany = async () => [];
    const bertieRow = db.user.rows.find((row) => row.id === bertie.id);
    for (const [change, on] of [
      [{ whatsNewSeenAt: null }, false],
      [{ chatRooms: [{ lastReadAt: null }] }, false],
      [{ chatRooms: [{ lastReadAt: new Date() }] }, true]
    ]) {
      Object.assign(bertieRow, change);
      const html = renderToStaticMarkup(await MemberPage({ params: Promise.resolve({ id: bertie.id }) }));
      assert.equal(html.includes('Message Bertie'), on);
      assert.equal(html.includes('Bertie isn’t on the new app or website yet'), !on);
      const { json } = await call(profile, { method: 'GET', token: await appToken(me), params: { userId: bertie.id } });
      assert.deepEqual([json.member.onApp, json.member.canMessage], [on, on]);
    }
  } finally {
    db.userBlock.findMany = findMany;
    db.user.findFirst = findFirst;
  }
});
