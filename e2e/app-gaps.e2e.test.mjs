// End-to-end: the app API endpoints that close the gaps with the website
// (2026-12-01): the members wall (GET /api/v1/members with filters and
// pages), "Your evenings" (GET /api/v1/me/evenings), nights together on a
// profile, and createdAt / photoCount on event cards. Members A and B (and
// the admin test member when set) from the e2e env file; A and B book the
// test event to check "both going", and give their places back afterwards.
//
//   node --test e2e/app-gaps.e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
const ctx = {};

// Fields other members must never see (lib/publicProfile.js).
const PRIVATE = [
  'email',
  'phoneNumber',
  'preferredContactMethod',
  'profilePhotoUrl',
  'profilePhotoOriginalUrl',
  'passwordHash',
  'firstName',
  'lastName',
  'fullName',
  'generalPhotoConsent',
  'groupFaceConsent',
  'otherFaceConsent',
  'taggingConsent',
  'photoConsents',
  'sessionVersion',
  'betaApprovedAt',
  'isPlaceholder',
  'role'
];

function assertPublic(member, where) {
  assert.ok(member?.id, `${where}: member has an id`);
  for (const key of PRIVATE) assert.equal(key in member, false, `${where}: "${key}" must not be exposed`);
  // The test members' email addresses appear nowhere.
  const text = JSON.stringify(member).toLowerCase();
  for (const email of [s.a.email, s.b.email, s.admin.email].filter(Boolean)) {
    assert.equal(text.includes(email.toLowerCase()), false, `${where}: no email addresses`);
  }
}

// GET with the reply's headers (lib.mjs's helper only returns the body).
async function getWithHeaders(token, path) {
  const res = await fetch(`${s.baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) };
}

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.b = await login(s.baseUrl, s.b.email, s.b.password);
  ctx.A = api(s.baseUrl, ctx.a.token);
  ctx.B = api(s.baseUrl, ctx.b.token);
  if (s.adminReady) {
    ctx.admin = await login(s.baseUrl, s.admin.email, s.admin.password);
    ctx.ADMIN = api(s.baseUrl, ctx.admin.token);
  }
  const { json } = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  ctx.event = json.events.find((e) => e.slug === s.eventSlug);
  assert.ok(ctx.event, `test event "${s.eventSlug}" not found: run node e2e/setup.mjs`);
  await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
});

after(async () => {
  if (skip || !ctx.event) return;
  await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
});

test('the new endpoints need a signed-in member', { skip }, async () => {
  const anon = api(s.baseUrl);
  assert.equal((await anon('GET', '/api/v1/members')).status, 401);
  assert.equal((await anon('GET', '/api/v1/me/evenings')).status, 401);
  assert.equal((await anon('GET', `/api/v1/members/${ctx.b.user.id}`)).status, 401);
});

test('members wall: everyone by name, public fields only, not cached', { skip }, async () => {
  const { status, headers, json } = await getWithHeaders(ctx.a.token, '/api/v1/members');
  assert.equal(status, 200);
  // Never kept on the phone (iOS's URL cache isn't keyed by sign-in).
  assert.match(headers.get('cache-control') || '', /private, no-cache/);
  assert.match(headers.get('vary') || '', /Authorization/);
  assert.equal(json.filter, 'everyone');
  assert.ok(Array.isArray(json.members) && json.members.length > 0);
  assert.ok(json.members.length <= 60);
  assert.equal(typeof json.total, 'number');
  assert.equal(json.clubTotal, json.total + 1, 'clubTotal counts you too');
  assert.equal(typeof json.metCount, 'number');
  assert.ok(json.nextCursor === null || typeof json.nextCursor === 'string');
  assert.ok(!json.members.some((m) => m.id === ctx.a.user.id), 'you are not on your own wall');
  for (const m of json.members) {
    assertPublic(m, `wall ${m.id}`);
    assert.equal(typeof m.name, 'string');
    assert.equal(typeof m.met, 'boolean');
    assert.equal(typeof m.nightsTogether, 'number');
    assert.equal(m.met, m.nightsTogether > 0);
    assert.equal(typeof m.nightsCount, 'number');
    assert.equal(typeof m.newThisWeek, 'boolean');
    assert.match(m.joined || '', /^[A-Z][a-z]+ \d{4}$/);
    assert.equal(typeof m.note, 'string');
  }
  // Members with a photo first (the wall reads as faces), then by the name
  // each tile shows (wallName; a handle sorts under its first letter).
  const order = (list) => [...list].sort((x, y) => Number(Boolean(y.avatarUrl)) - Number(Boolean(x.avatarUrl)) || byWallName(x, y));
  assert.deepEqual(
    json.members.map((m) => m.id),
    order(json.members).map((m) => m.id),
    'photos first, then by the shown name'
  );
  const shown = json.members.map((m) => m.wallName.toLocaleLowerCase('en-GB'));
  assert.equal(new Set(shown).size, shown.length, 'every tile shows a different name');
});

// The wall's name order (lib/memberWall.js): punctuation-only names last, a leading @ ignored.
const hasLetter = (name) => /[\p{L}\p{N}]/u.test(String(name ?? ''));
const wallKey = (m) => String(m.wallName ?? '').replace(/^@/, '');
const byWallName = (x, y) =>
  Number(!hasLetter(x.wallName)) - Number(!hasLetter(y.wallName)) || wallKey(x).localeCompare(wallKey(y), 'en-GB', { sensitivity: 'base' });

test('members wall: pages follow on without repeats', { skip }, async () => {
  const first = await ctx.A('GET', '/api/v1/members?limit=5');
  assert.equal(first.status, 200);
  assert.equal(first.json.members.length, Math.min(5, first.json.total));
  if (!first.json.nextCursor) return; // a tiny club: one page
  const second = await ctx.A('GET', `/api/v1/members?limit=5&cursor=${encodeURIComponent(first.json.nextCursor)}`);
  assert.equal(second.status, 200);
  const ids = new Set(first.json.members.map((m) => m.id));
  assert.ok(second.json.members.length > 0);
  assert.ok(
    second.json.members.every((m) => !ids.has(m.id)),
    'no member on both pages'
  );
  const last = first.json.members.at(-1);
  const next = second.json.members[0];
  if (Boolean(last.avatarUrl) === Boolean(next.avatarUrl)) assert.ok(byWallName(next, last) >= 0, 'page two carries on the order');
});

test('members wall: search finds B, and combines with a filter', { skip }, async () => {
  const handle = ctx.b.user.instagramHandle;
  const found = await ctx.A('GET', `/api/v1/members?q=${encodeURIComponent(handle)}`);
  assert.equal(found.status, 200);
  const b = found.json.members.find((m) => m.id === ctx.b.user.id);
  assert.ok(b, 'B found by Instagram handle');
  assertPublic(b, 'search result');
  assert.equal(found.json.clubTotal, null, 'no club total while searching');
  const none = await ctx.A('GET', `/api/v1/members?q=${encodeURIComponent(handle)}&filter=met`);
  assert.equal(none.status, 200);
  assert.ok(
    none.json.members.every((m) => m.met),
    'met filter applies to the search too'
  );
});

test('members wall: New and Been-to-a-night-with-you filters', { skip }, async () => {
  const fresh = await ctx.A('GET', '/api/v1/members?filter=new&limit=100');
  assert.equal(fresh.status, 200);
  assert.equal(fresh.json.filter, 'new');
  const month = Date.now() - 31 * 86_400_000;
  for (const m of fresh.json.members) assert.ok(new Date(m.memberSince).getTime() >= month, 'joined in the last 30 days');
  const newest = (list) =>
    [...list].sort((x, y) => Number(Boolean(y.avatarUrl)) - Number(Boolean(x.avatarUrl)) || new Date(y.memberSince) - new Date(x.memberSince));
  assert.deepEqual(
    fresh.json.members.map((m) => m.id),
    newest(fresh.json.members).map((m) => m.id),
    'photos first, then newest first'
  );

  const met = await ctx.A('GET', '/api/v1/members?filter=met&limit=100');
  assert.equal(met.status, 200);
  assert.equal(met.json.filter, 'met');
  assert.ok(met.json.members.every((m) => m.met && m.nightsTogether > 0));
  assert.equal(met.json.total, met.json.metCount, 'every gent you’ve met is on the met filter');
});

test('profile: nights together shows a night you are both going to', { skip }, async () => {
  const before = await ctx.A('GET', `/api/v1/members/${ctx.b.user.id}`);
  assert.equal(before.status, 200);
  assertPublic(before.json.member, 'profile');
  assert.ok(Array.isArray(before.json.member.nightsTogether));
  assert.equal(typeof before.json.member.nightsTogetherCount, 'number');
  assert.equal(typeof before.json.member.bothGoingCount, 'number');
  assert.ok(!before.json.member.nightsTogether.some((n) => n.id === ctx.event.id));

  assert.equal((await ctx.A('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {})).status, 200);
  assert.equal((await ctx.B('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {})).status, 200);
  const both = await ctx.A('GET', `/api/v1/members/${ctx.b.user.id}`);
  const night = both.json.member.nightsTogether.find((n) => n.id === ctx.event.id);
  assert.ok(night, 'the test event is a night together');
  assert.equal(night.isPast, false);
  assert.equal(night.myRsvp, 'CONFIRMED');
  assert.ok(night.createdAt, 'cards carry createdAt');
  assert.equal(both.json.member.bothGoingCount, before.json.member.bothGoingCount + 1);
  assert.equal(both.json.member.nightsTogetherCount, before.json.member.nightsTogetherCount, 'upcoming nights don’t count as been to');
  for (const n of both.json.member.nightsTogether) {
    assert.equal('galleryUrl' in n, false);
    assert.equal('featuredPhotoIds' in n, false);
  }

  // The wall's "going to the next night" filter, when the test event is the next one.
  const wall = await ctx.A('GET', '/api/v1/members?filter=going&limit=100');
  assert.equal(wall.status, 200);
  if (wall.json.nextNight?.id === ctx.event.id) {
    assert.equal(wall.json.filter, 'going');
    assert.ok(
      wall.json.members.some((m) => m.id === ctx.b.user.id),
      'B is going to the next night'
    );
  }

  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  const after = await ctx.A('GET', `/api/v1/members/${ctx.b.user.id}`);
  assert.ok(!after.json.member.nightsTogether.some((n) => n.id === ctx.event.id), 'gone once B gives his place back');
});

test('profile: your own has no nights together', { skip }, async () => {
  const mine = await ctx.A('GET', `/api/v1/members/${ctx.a.user.id}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.json.member.isMe, true);
  assert.deepEqual(mine.json.member.nightsTogether, []);
  assert.equal(mine.json.member.canMessage, false);
  assert.equal(typeof mine.json.member.eventsAttended, 'number');
});

test('your evenings: gents met and nights attended', { skip }, async () => {
  const { status, headers, json } = await getWithHeaders(ctx.a.token, '/api/v1/me/evenings');
  assert.equal(status, 200);
  // Never kept on the phone (iOS's URL cache isn't keyed by sign-in).
  assert.match(headers.get('cache-control') || '', /private, no-cache/);
  assert.match(headers.get('vary') || '', /Authorization/);
  assert.ok(Array.isArray(json.gentsMet));
  assert.ok(Array.isArray(json.nightsAttended));
  assert.equal(typeof json.gentsMetCount, 'number');
  assert.equal(json.nightsAttendedCount, json.nightsAttended.length);
  assert.ok(json.gentsMet.length <= 24 && json.gentsMet.length <= json.gentsMetCount);
  for (const g of json.gentsMet) {
    assertPublic(g.member, 'gents met');
    assert.ok(g.member.id !== ctx.a.user.id);
    assert.ok(Number.isInteger(g.nights) && g.nights > 0);
  }
  const counts = json.gentsMet.map((g) => g.nights);
  assert.deepEqual(
    counts,
    [...counts].sort((x, y) => y - x),
    'most nights together first'
  );
  const now = Date.now();
  for (const n of json.nightsAttended) {
    assert.ok(new Date(n.startTime).getTime() < now, 'only past nights');
    assert.equal(n.myRsvp, 'CONFIRMED');
    assert.ok(n.createdAt);
    assert.ok(!('photoCount' in n) || Number.isInteger(n.photoCount));
    assert.equal('galleryUrl' in n, false);
  }
  // The same gents as the wall's met filter.
  const wall = await ctx.A('GET', '/api/v1/members?filter=met&limit=100');
  assert.equal(wall.json.total, json.gentsMetCount);
});

test('event cards: createdAt everywhere, photoCount only on past nights', { skip }, async () => {
  const up = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  assert.equal(up.status, 200);
  for (const e of up.json.events) {
    assert.ok(e.createdAt, 'upcoming cards carry createdAt');
    assert.equal('photoCount' in e, false);
    assert.equal('galleryUrl' in e, false);
    assert.equal('featuredPhotoIds' in e, false);
  }
  const past = await ctx.A('GET', '/api/v1/events?scope=past');
  assert.equal(past.status, 200);
  past.json.events.forEach((e, i) => {
    assert.ok(e.createdAt);
    if ('photoCount' in e) {
      assert.ok(Number.isInteger(e.photoCount) && e.photoCount >= 0);
      assert.ok(i < 12, 'photo counts only on the latest 12');
    }
    assert.equal('featuredPhotoIds' in e, false);
  });
  const detail = await ctx.A('GET', `/api/v1/events/${ctx.event.id}`);
  assert.equal(detail.status, 200);
  assert.ok(detail.json.event.createdAt);
  assert.equal('photoCount' in detail.json.event, false, 'no photo count before the night');
  assert.equal('featuredPhotoIds' in detail.json.event, false);
});

test('admin: the wall and profiles stay public-only for admins too', { skip: skip || (!s.adminReady && 'admin test member not set') }, async () => {
  const wall = await ctx.ADMIN('GET', `/api/v1/members?q=${encodeURIComponent(ctx.a.user.instagramHandle)}`);
  assert.equal(wall.status, 200);
  const a = wall.json.members.find((m) => m.id === ctx.a.user.id);
  assert.ok(a);
  assertPublic(a, 'admin wall');
  const profile = await ctx.ADMIN('GET', `/api/v1/members/${ctx.a.user.id}`);
  assert.equal(profile.status, 200);
  assertPublic(profile.json.member, 'admin profile');
  const evenings = await ctx.ADMIN('GET', '/api/v1/me/evenings');
  assert.equal(evenings.status, 200);
  for (const g of evenings.json.gentsMet) assertPublic(g.member, 'admin evenings');
});
