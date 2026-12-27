// What an admin sees about someone who's said they're under 18 (npm run
// test:unit): the box at the top of their page, and what the app is sent for its
// own. Each line is there only if it's so.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { appToken, call, cookie, load, reset } from './helpers/site.mjs';
import { club, inDays } from './helpers/club.mjs';

const { default: MemberPage } = await load('app/admin/members/[handle]/page.js');
const { GET } = await load('app/api/v1/admin/members/[userId]/route.js');
const { GET: list } = await load('app/api/v1/admin/members/route.js');

let it;
beforeEach(async () => {
  reset();
  it = await club();
  cookie.session = { user: { id: 'archie', role: 'ADMIN' } };
  cookie.admin = cookie.session;
});
const SAID = new Date('2026-12-26T16:12:00Z');
const block = (at = new Date()) => (it.alfie.under18At = at);
const words = (html) => html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s*\n\s*/g, '\n').trim();
const page = async () => words(renderToStaticMarkup(await MemberPage({ params: Promise.resolve({ handle: 'alfie.example' }) })));
const inApp = async () => (await call(GET, { method: 'GET', params: { userId: 'alfie' }, token: await appToken(it.archie) })).json;
const pay = (more = {}) => (it.alfie.supporter = { status: 'active', endsAt: inDays(20), paidUntil: inDays(20), ...more });

test('the box is at the top of their page, word for word as approved', async () => {
  pay({ endsAt: new Date('2027-01-20'), paidUntil: new Date('2027-01-20') });
  block(SAID);
  const box = [
    'Alfie told us they’re under 18',
    'On Saturday 26 December at 4.12pm. Nothing has been deleted. While you check:',
    'They’re signed out, and can’t sign in.',
    'They’re hidden from other members.',
    'Their places at nights are held, and they’re off the door list.',
    'Club emails have stopped, and their support payment won’t renew.',
    'If it was a mistake, you can unblock them.',
    'If they are under 18, or you can’t tell by 25 January, remove them.',
    'Unblock Alfie'
  ].join('\n');
  const text = await page();
  assert.ok(text.includes(box), text);
  assert.ok(text.indexOf(box) < text.indexOf('Photography notice'));
  assert.equal(text.split('Unblock Alfie').length, 2, 'one button, not the old one as well');
});

test('it leaves out what isn’t so: no places held, or no payment stopped', async () => {
  block();
  assert.match(await page(), /\nClub emails have stopped\.\n/);
  pay({ endsAt: null }); // Stripe couldn't be reached yet
  assert.match(await page(), /\nClub emails have stopped\.\n/);
  it.alfie.eventsSignedUp.splice(1);
  assert.doesNotMatch(await page(), /Their places at nights/);
});

test('the night says “Place held”, and nothing says they’re going', async () => {
  assert.match(await page(), /Alfie is going to New Year Social/);
  assert.match(await page(), /Going, /);
  block();
  const text = await page();
  assert.match(text, /New Year Social\nPlace held, /);
  assert.match(text, /Autumn Social\nCame, /);
  assert.doesNotMatch(text, /is going to|\nGoing/);
  assert.match(text, /One night with us, most recently Autumn Social\./);
});

test('a held night that’s since been and gone isn’t one they were at', async () => {
  block(inDays(-5));
  it.next.startTime = inDays(-2);
  assert.match(await page(), /One night with us, most recently Autumn Social\./);
  assert.match(await page(), /Place held/);
});

test('there’s no adding them to a night until they’re unblocked', async () => {
  it.alfie.eventsSignedUp.pop();
  it.next.attendees.pop();
  assert.match(await page(), /Add Alfie to a night/);
  block();
  assert.doesNotMatch(await page(), /Add Alfie to a night/);
});

test('someone who isn’t blocked: no box, and no Unblock', async () => {
  assert.doesNotMatch(await page(), /under 18|Unblock/);
  const { member, events } = await inApp();
  assert.equal(member.under18, null);
  assert.equal(member.blocked, false);
  assert.deepEqual(events.map((e) => e.held), [false, false]);
});

test('the app is sent the same words, and which places are held', async () => {
  pay();
  block(SAID);
  const { member, events } = await inApp();
  assert.equal(member.blocked, true);
  assert.equal(member.under18.title, 'Alfie told us they’re under 18');
  assert.equal(member.under18.points.length, 4);
  assert.deepEqual(member.under18.unblock, {
    label: 'Unblock Alfie',
    title: 'Unblock Alfie?',
    body: 'Only if you’re sure Alfie is 18 or over. Alfie can sign in again, and is asked again when they do. Their profile comes back, and so do their places at any night that isn’t full.'
  });
  const by = (id) => events.find((e) => e.id === id);
  // The status is as before for the apps people have, which show it as it comes.
  assert.deepEqual([by('new-year-social').status, by('new-year-social').held], ['CONFIRMED', true]);
  assert.equal(by('autumn-social').held, false);
  assert.equal(by('new-year-social').checkedInAt, undefined);
});

test('the app’s list of members says who’s blocked, so it doesn’t offer to add them', async () => {
  block();
  const { json } = await call(list, { method: 'GET', token: await appToken(it.archie) });
  assert.deepEqual(json.members.filter((m) => m.blocked).map((m) => m.id), ['alfie']);
});
