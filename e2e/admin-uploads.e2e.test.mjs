// End-to-end: uploads through the site and to Pinstripe, and admin event
// management. Uses member A and the admin test member (E2E_ADMIN_* in the e2e
// env file; dev/UAT only). The test event is created unpublished, so no
// "new event" push goes out, and deleted at the end.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSettings, api, login } from './lib.mjs';

const s = loadSettings();
const skip = !s.ready && `test members not set in ${s.file}`;
const skipAdmin = (!s.ready || !s.adminReady) && `admin test member not set in ${s.file}`;
const ctx = {};
const PNG = readFileSync(new URL('../mobile/assets/images/icon.png', import.meta.url));

function imageForm(name = 'e2e.png') {
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), name);
  return form;
}

before(async () => {
  if (skip) return;
  ctx.a = await login(s.baseUrl, s.a.email, s.a.password);
  ctx.A = api(s.baseUrl, ctx.a.token);
  if (!skipAdmin) {
    ctx.admin = await login(s.baseUrl, s.admin.email, s.admin.password);
    ctx.ADMIN = api(s.baseUrl, ctx.admin.token);
  }
});

after(async () => {
  if (ctx.createdEventId) await ctx.ADMIN('DELETE', `/api/events/${ctx.createdEventId}`).catch(() => {});
  if (ctx.avatarSet) await ctx.A('DELETE', '/api/v1/me/avatar').catch(() => {});
});

test('chat image: upload through the site to Pinstripe', { skip }, async () => {
  const res = await fetch(`${s.baseUrl}/api/v1/chat/images`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ctx.a.token}` },
    body: imageForm()
  });
  const json = await res.json();
  assert.equal(res.status, 200, JSON.stringify(json));
  assert.match(json.imageUrl, /^pinstripe:/);
});

test('chat image: wrong file type is refused', { skip }, async () => {
  const form = new FormData();
  form.append('file', new Blob(['not an image'], { type: 'text/plain' }), 'e2e.txt');
  const res = await fetch(`${s.baseUrl}/api/v1/chat/images`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ctx.a.token}` },
    body: form
  });
  assert.equal(res.status, 400);
});

test('avatar: signed upload straight to Pinstripe, set, then remove', { skip }, async () => {
  const target = await ctx.A('POST', '/api/v1/me/avatar');
  assert.equal(target.status, 200, JSON.stringify(target.json));
  const { url, token, kind, field } = target.json.upload;
  const form = new FormData();
  form.append(field, new Blob([PNG], { type: 'image/png' }), 'avatar.png');
  form.append('kind', kind);
  const up = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const uploaded = await up.json();
  assert.ok(up.ok, `Pinstripe upload → ${up.status} ${JSON.stringify(uploaded)}`);
  const photoId = uploaded.data?.id || uploaded.photo?.id || uploaded.id;
  assert.ok(photoId, `no photo id in ${JSON.stringify(uploaded)}`);

  const set = await ctx.A('PUT', '/api/v1/me/avatar', { photoId: String(photoId) });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  assert.ok(set.json.avatarUrl);
  ctx.avatarSet = true;
  const me = await ctx.A('GET', '/api/v1/me');
  assert.equal(me.json.me.avatarUrl, set.json.avatarUrl);

  const removed = await ctx.A('DELETE', '/api/v1/me/avatar');
  assert.equal(removed.status, 200);
  ctx.avatarSet = false;
});

test('admin: members cannot use admin routes', { skip }, async () => {
  const res = await ctx.A('GET', '/api/v1/admin/overview');
  assert.equal(res.status, 403);
  const create = await ctx.A('POST', '/api/events', { title: 'Nope', slug: 'e2e-nope', startTime: new Date().toISOString() });
  assert.ok([401, 403].includes(create.status), `member created an event: ${create.status}`);
});

test('admin: overview loads', { skip: skipAdmin }, async () => {
  const res = await ctx.ADMIN('GET', '/api/v1/admin/overview');
  assert.equal(res.status, 200, JSON.stringify(res.json));
});

test('admin: create, edit and delete an unpublished event', { skip: skipAdmin }, async () => {
  const slug = `e2e-admin-${Date.now()}`;
  const start = new Date(Date.UTC(2031, 0, 1, 19)).toISOString();
  const created = await ctx.ADMIN('POST', '/api/events', {
    title: 'E2E admin event (ignore)',
    slug,
    startTime: start,
    published: false
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  ctx.createdEventId = created.json.event.id;

  const edited = await ctx.ADMIN('PUT', `/api/events/${ctx.createdEventId}`, { location: 'Nowhere (e2e)' });
  assert.equal(edited.status, 200, JSON.stringify(edited.json));

  const detail = await ctx.ADMIN('GET', `/api/v1/admin/events/${ctx.createdEventId}`);
  assert.equal(detail.status, 200, JSON.stringify(detail.json));
  assert.equal(detail.json.event.location, 'Nowhere (e2e)');

  // Unpublished: members don't see it.
  const list = await ctx.A('GET', '/api/v1/events?scope=upcoming');
  assert.ok(!list.json.events.some((e) => e.id === ctx.createdEventId), 'unpublished event is visible to members');

  const deleted = await ctx.ADMIN('DELETE', `/api/events/${ctx.createdEventId}`);
  assert.ok([200, 204].includes(deleted.status), `delete → ${deleted.status}`);
  ctx.createdEventId = null;
});
