// End-to-end: admin moderation of event chat (report → remove → ban →
// unban), RSVP reminders, the event cover, and gallery upload set-up. Uses
// members A and B and the admin test member (dev/UAT only).
// The site tells the chat server about removals and bans through Postgres
// notifications, which on Workers go via Hyperdrive and PgBouncer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, api, login, connectChat, clientId } from './lib.mjs';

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
  await ctx.A('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {});
  await ctx.B('POST', `/api/v1/events/${ctx.event.id}/rsvp`, {});
  ctx.chatA = await connectChat(ctx.a.chatUrl, ctx.a.chatToken);
  ctx.chatB = await connectChat(ctx.b.chatUrl, ctx.b.chatToken);
  const joined = await ctx.chatA.request({ type: 'join', eventId: ctx.event.id });
  ctx.roomId = joined.roomId;
  await ctx.chatB.request({ type: 'join', roomId: ctx.roomId });
});

after(async () => {
  ctx.chatA?.close();
  ctx.chatB?.close();
  if (skip || !ctx.event) return;
  await ctx.ADMIN('DELETE', `/api/admin/members/${ctx.b.user.id}/chat-ban`).catch(() => {});
  await ctx.ADMIN('PATCH', `/api/events/${ctx.event.id}/cover`, { coverImageUrl: null }).catch(() => {});
  await ctx.A('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
  await ctx.B('DELETE', `/api/v1/events/${ctx.event.id}/rsvp`);
});

test('moderation: report → admin removes (live) and bans → unban', { skip }, async () => {
  const cid = clientId();
  const sent = await ctx.chatB.request({ type: 'send', roomId: ctx.roomId, clientId: cid, body: `E2E report me ${cid}` });
  assert.equal(sent.type, 'sent', sent.message);
  await ctx.chatA.waitFor((m) => m.type === 'message' && m.message?.id === sent.message.id);

  const reported = await ctx.chatA.request({ type: 'report', messageId: sent.message.id, reason: 'E2E test report' });
  assert.notEqual(reported.type, 'error', reported.message);

  const reports = await ctx.ADMIN('GET', '/api/v1/admin/reports');
  assert.equal(reports.status, 200, JSON.stringify(reports.json));
  const item = reports.json.items.find((i) => i.message?.id === sent.message.id);
  assert.ok(item, 'reported message is in the admin list');
  const reportId = item.reports[0].id;

  const deletedLive = ctx.chatA.waitFor((m) => m.type === 'deleted' && m.messageId === sent.message.id, 10000, 'live removal at A');
  const action = await ctx.ADMIN('POST', `/api/admin/chat-reports/${reportId}`, { action: 'remove_and_ban' });
  assert.equal(action.status, 200, JSON.stringify(action.json));
  await deletedLive; // site → pg_notify → chat server → A

  // The chat server reloads B on the ban notification; give it a moment.
  let refused;
  for (let i = 0; i < 10; i++) {
    refused = await ctx.chatB.request({ type: 'send', roomId: ctx.roomId, clientId: clientId(), body: 'E2E while banned' });
    if (refused.type === 'error') break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(refused.type, 'error', 'a banned member could still post');

  const unban = await ctx.ADMIN('DELETE', `/api/admin/members/${ctx.b.user.id}/chat-ban`);
  assert.equal(unban.status, 200, JSON.stringify(unban.json));
  let allowed;
  for (let i = 0; i < 10; i++) {
    allowed = await ctx.chatB.request({ type: 'send', roomId: ctx.roomId, clientId: clientId(), body: 'E2E after unban' });
    if (allowed.type === 'sent') break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(allowed.type, 'sent', 'unbanned member still cannot post');
});

test('RSVP reminder: “are you coming?” is news, so without the app it needs a yes; “you’re going” doesn’t', { skip }, async () => {
  const remind = (kind) => ctx.ADMIN('POST', '/api/admin/rsvp-reminders/send', { userId: ctx.b.user.id, eventId: ctx.event.id, kind });
  const news = async (emailNews) => {
    const res = await ctx.B('PATCH', '/api/v1/me', { emailNews });
    assert.equal(res.status, 200, JSON.stringify(res.json));
  };
  try {
    await news(true);
    const yes = await remind();
    assert.equal(yes.status, 200, JSON.stringify(yes.json));
    assert.ok(['push', 'email'].includes(yes.json.via), JSON.stringify(yes.json));
    await news(false);
    const no = await remind();
    // With the app it's a notification, which has its own switch on the phone.
    if (no.status === 200) assert.equal(no.json.via, 'push', JSON.stringify(no.json));
    else assert.equal(no.status, 400, JSON.stringify(no.json));
    const going = await remind('going');
    assert.equal(going.status, 200, JSON.stringify(going.json));
  } finally {
    await news(false);
  }
});

test('event cover: admin sets and clears it', { skip }, async () => {
  const url = `${s.baseUrl}/images/Logo.svg`;
  const set = await ctx.ADMIN('PATCH', `/api/events/${ctx.event.id}/cover`, { coverImageUrl: url, coverFocus: { x: 50, y: 40 } });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  assert.equal(set.json.event.coverImageUrl, url);
  const cleared = await ctx.ADMIN('PATCH', `/api/events/${ctx.event.id}/cover`, { coverImageUrl: null });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.json));
  assert.equal(cleared.json.event.coverImageUrl, null);
});

test('gallery: details for the app, and Pinstripe gives an upload token', { skip }, async () => {
  const res = await ctx.A('GET', `/api/v1/events/${ctx.event.id}/gallery`);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const g = res.json.gallery || res.json;
  assert.ok(g.apiBase && g.siteSlug && g.eventSlug, JSON.stringify(res.json));
  // Like the app: the first gallery view creates the Pinstripe event if needed.
  const base = `${g.apiBase}/api/sites/${encodeURIComponent(g.siteSlug)}/events/${encodeURIComponent(g.eventSlug)}`;
  const params = new URLSearchParams({ page: '1', limit: '1', createIfMissing: 'true', eventTitle: g.eventTitle || 'E2E test event', eventDate: g.eventDate || '' });
  const list = await fetch(`${base}/photos?${params}`, { headers: { Origin: s.baseUrl, Authorization: `Bearer ${g.pass}` } });
  assert.ok(list.ok, `gallery list → ${list.status}`);
  const token = await fetch(`${g.apiBase}/api/public/upload-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: s.baseUrl, Authorization: `Bearer ${g.pass}` },
    body: JSON.stringify({ siteSlug: g.siteSlug, eventSlug: g.eventSlug })
  });
  const body = await token.json().catch(() => ({}));
  assert.ok(token.ok && (body.data?.token || body.token), `upload token → ${token.status} ${JSON.stringify(body).slice(0, 200)}`);
});
