// Someone who's said they're under 18 is hidden from other members while an
// admin checks (npm run test:unit): each place that lists, finds or opens a
// member. The chats are in chat-server/test/under18.test.js.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, db, load, reset } from './helpers/site.mjs';
import { club } from './helpers/club.mjs';

const { GET: members } = await load('app/api/v1/members/route.js');
const { GET: member } = await load('app/api/v1/members/[userId]/route.js');
const { GET: event } = await load('app/api/v1/events/[eventId]/route.js');
const { GET: evenings } = await load('app/api/v1/me/evenings/route.js');
const { default: MembersPage } = await load('app/members/page.js');
const memberPage = await load('app/members/[id]/page.js');
const { default: DashboardPage } = await load('app/dashboard/page.js');
const { guestList } = await load('app/events/_lib/nights.js');
const { gentsMetCounts } = await load('lib/memberNights.js');
const { supportBoard } = await load('lib/support/members.js');
const { ownPagePreview } = await load('lib/linkPreview.js');
const { ON_APP_WHERE } = await load('lib/onApp.js');

let it;
beforeEach(async () => {
  reset();
  it = await club();
  cookie.session = { user: { id: 'bertie', role: 'MEMBER', emailVerified: true, firstName: 'Bertie' } };
});
const block = () => (it.alfie.under18At = new Date());
const get = async (handler, params = {}, url) => call(handler, { method: 'GET', params, url, token: await appToken(it.bertie) });
const page = async (Page, props = {}) => renderToStaticMarkup(await Page({ params: Promise.resolve({}), searchParams: Promise.resolve({}), ...props }));

// Each looks for Alfie twice: there before, gone after. And Bertie or Archie
// stays, so an empty page doesn't pass.
const PLACES = {
  'the app’s members': async () => JSON.stringify((await get(members)).json),
  'the app’s search': async () => JSON.stringify((await get(members, {}, 'https://www.manchestergents.com/api/v1/members?q=example')).json),
  'who can be messaged or added to a chat': async () => JSON.stringify((await get(members, {}, 'https://www.manchestergents.com/api/v1/members?for=chat')).json),
  'who’s coming, in the app': async () => JSON.stringify((await get(event, { eventId: 'new-year-social' })).json.event.attendees),
  'your evenings, in the app': async () => JSON.stringify((await get(evenings)).json.gentsMet),
  'the members page': async () => page(MembersPage),
  'the members page, searching': async () => page(MembersPage, { searchParams: Promise.resolve({ q: 'example' }) }),
  'the members page, who’s going next': async () => page(MembersPage, { searchParams: Promise.resolve({ show: 'next' }) }),
  'the home page': async () => page(DashboardPage),
  'who’s coming, on the website': async () => JSON.stringify(await guestList('new-year-social')),
  'the supporters’ wall': async () => JSON.stringify((await supportBoard()).named)
};
for (const [place, look] of Object.entries(PLACES)) {
  test(`hidden: ${place}`, async () => {
    for (const id of ['alfie', 'archie']) await db.supporter.create({ data: { userId: id, stripeCustomerId: `cus_${id}`, status: 'active', amountPence: 500 } });
    const before = await look();
    assert.match(before, /Alfie/, 'there before');
    block();
    const after = await look();
    assert.doesNotMatch(after, /Alfie|alfie/);
    assert.match(after, /Archie/, 'the others stay');
  });
}

test('their profile isn’t there by its address, in the app or on the website, nor is their name', async () => {
  const open = () => get(member, { userId: 'alfie' });
  const props = { params: Promise.resolve({ id: 'alfie' }) };
  assert.equal((await open()).status, 200);
  assert.match(await page(memberPage.default, props), /Alfie/);
  assert.match((await memberPage.generateMetadata(props)).title, /Alfie/);
  block();
  const { status, json } = await open();
  assert.deepEqual([status, JSON.stringify(json).includes('Alfie')], [404, false]);
  await assert.rejects(() => page(memberPage.default, props), /not found/);
  assert.equal((await memberPage.generateMetadata(props)).title, 'Member | Manchester Gents');
});

test('nor in the preview of a link to it', async () => {
  const preview = () => ownPagePreview(new URL('https://www.manchestergents.com/members/alfie'));
  assert.match((await preview()).title, /Alfie/);
  block();
  assert.equal(await preview(), null);
});

test('their place still counts, so the night doesn’t oversell', async () => {
  block();
  const { event: shown } = (await get(event, { eventId: 'new-year-social' })).json;
  assert.deepEqual([shown.attendeeCount, shown.spotsLeft], [3, 7]);
});

test('they aren’t one of the gents you’ve met, nor counted', async () => {
  assert.deepEqual([...(await gentsMetCounts('bertie')).keys()].sort(), ['alfie', 'archie']);
  block();
  assert.deepEqual([...(await gentsMetCounts('bertie')).keys()], ['archie']);
  assert.equal((await get(evenings)).json.gentsMetCount, 1);
  assert.match(await page(MembersPage), /1 /);
});

test('their support still counts, without their name', async () => {
  await db.supporter.create({ data: { userId: 'alfie', stripeCustomerId: 'cus_a', status: 'active', amountPence: 500 } });
  block();
  const board = await supportBoard();
  assert.deepEqual([board.count, board.named.length, board.quiet], [1, 0, 1]);
});

test('an admin who isn’t in the admin pages sees what members see', async () => {
  block();
  const { json } = await call(members, { method: 'GET', token: await appToken(it.archie) });
  assert.doesNotMatch(JSON.stringify(json), /Alfie/);
});

test('nobody can start a chat with them: they aren’t offered (the chat server refuses it too)', () => {
  assert.equal(ON_APP_WHERE.under18At, null);
});
