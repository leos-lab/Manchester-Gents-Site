// End-to-end: the door list API (tick a gent off as he arrives, undo it) and
// the admin role API (make member B an admin, then a member again). Uses
// members A and B and the admin test member (dev/UAT only); never touches
// real members. B is always put back to MEMBER in the after hook.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = (!s.ready || !s.adminReady) && `test members or admin not set in ${s.file}`;
const ctx = {};

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.b = await login(s.baseUrl, s.b.email, s.b.password);
  ctx.admin = await login(s.baseUrl, s.admin.email, s.admin.password);
  ctx.A = api(s.baseUrl, ctx.a.token);
  ctx.B = api(s.baseUrl, ctx.b.token);
  ctx.ADMIN = api(s.baseUrl, ctx.admin.token);
  const { json } = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  ctx.event = json.events.find((e) => e.slug === s.eventSlug);
  assert.ok(ctx.event, 'test event missing: run node e2e/setup.mjs');
  // A is going; B isn't on the list.
  await ctx.A('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {});
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`).catch(() => {});
});

after(async () => {
  if (skip) return;
  // Never leave B an admin.
  if (ctx.b) await ctx.ADMIN('PATCH', `/api/v1/admin/members/${ctx.b.user.id}`, { role: 'MEMBER' }).catch(() => {});
  if (ctx.event) await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`).catch(() => {});
});

const attendee = async (userId) => {
  const { status, json } = await ctx.ADMIN('GET', `/api/v1/admin/events/${ctx.event.id}`);
  assert.equal(status, 200, JSON.stringify(json));
  return json.attendees.find((x) => x.member.id === userId);
};

test('door: tick a gent off, then undo it', { skip }, async () => {
  const door = `/api/v1/admin/events/${ctx.event.id}/door`;
  const before = await attendee(ctx.a.user.id);
  assert.ok(before, 'A is on the guest list');
  assert.ok('checkedInAt' in before, 'GET event includes checkedInAt for each attendee');

  const tick = await ctx.ADMIN('POST', door, { userId: ctx.a.user.id, arrived: true });
  assert.equal(tick.status, 200, JSON.stringify(tick.json));
  assert.equal(tick.json.userId, ctx.a.user.id);
  assert.equal(typeof tick.json.checkedInAt, 'string');
  assert.ok(!Number.isNaN(Date.parse(tick.json.checkedInAt)));
  assert.equal((await attendee(ctx.a.user.id)).checkedInAt, tick.json.checkedInAt);

  // Ticking again keeps the first arrival time.
  const again = await ctx.ADMIN('POST', door, { userId: ctx.a.user.id, arrived: true });
  assert.equal(again.status, 200);
  assert.equal(again.json.checkedInAt, tick.json.checkedInAt);

  const undo = await ctx.ADMIN('POST', door, { userId: ctx.a.user.id, arrived: false });
  assert.equal(undo.status, 200, JSON.stringify(undo.json));
  assert.deepEqual(undo.json, { userId: ctx.a.user.id, checkedInAt: null });
  assert.equal((await attendee(ctx.a.user.id)).checkedInAt, null);
});

test('door: refuses members, strangers and bad requests', { skip }, async () => {
  const door = `/api/v1/admin/events/${ctx.event.id}/door`;
  const asMember = await ctx.A('POST', door, { userId: ctx.a.user.id, arrived: true });
  assert.equal(asMember.status, 403, 'members can’t use the door list');
  const notOnList = await ctx.ADMIN('POST', door, { userId: ctx.b.user.id, arrived: true });
  assert.equal(notOnList.status, 404, 'B isn’t on the guest list');
  const bad = await ctx.ADMIN('POST', door, { userId: ctx.a.user.id, arrived: 'yes' });
  assert.equal(bad.status, 400);
  const noEvent = await ctx.ADMIN('POST', '/api/v1/admin/events/no-such-event/door', { userId: ctx.a.user.id, arrived: true });
  assert.equal(noEvent.status, 404);
});

test('role: make B an admin, then a member again', { skip }, async () => {
  const path = `/api/v1/admin/members/${ctx.b.user.id}`;
  assert.equal((await ctx.B('GET', '/api/v1/admin/overview')).status, 403, 'B starts as a member');

  const up = await ctx.ADMIN('PATCH', path, { role: 'ADMIN' });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.equal(up.json.member.id, ctx.b.user.id);
  assert.equal(up.json.member.isAdmin, true);
  assert.equal((await ctx.B('GET', '/api/v1/admin/overview')).status, 200, 'B can use admin routes straight away');

  // B can't demote himself, even as an admin.
  const self = await api(s.baseUrl, ctx.b.token)('PATCH', path, { role: 'MEMBER' });
  assert.equal(self.status, 409, JSON.stringify(self.json));

  const down = await ctx.ADMIN('PATCH', path, { role: 'MEMBER' });
  assert.equal(down.status, 200, JSON.stringify(down.json));
  assert.equal(down.json.member.isAdmin, false);
  assert.equal((await ctx.B('GET', '/api/v1/admin/overview')).status, 403, 'B is a member again');
});

test('role: refuses members, self-demotion and bad values', { skip }, async () => {
  const asMember = await ctx.A('PATCH', `/api/v1/admin/members/${ctx.b.user.id}`, { role: 'ADMIN' });
  assert.equal(asMember.status, 403);
  const self = await ctx.ADMIN('PATCH', `/api/v1/admin/members/${ctx.admin.user.id}`, { role: 'MEMBER' });
  assert.equal(self.status, 409, 'an admin can’t remove his own admin role');
  const bad = await ctx.ADMIN('PATCH', `/api/v1/admin/members/${ctx.b.user.id}`, { role: 'OWNER' });
  assert.equal(bad.status, 400);
  const missing = await ctx.ADMIN('PATCH', '/api/v1/admin/members/no-such-member', { role: 'ADMIN' });
  assert.equal(missing.status, 404);
});
