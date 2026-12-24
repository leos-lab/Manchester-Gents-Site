// Emails about nights and club news only go to members who've said yes; ones
// about a night someone has booked go to everyone going (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appToken, call, db, load, mail, mailHosts, reset } from './helpers/site.mjs';

const announce = (await load('app/api/v1/admin/announcements/route.js')).POST;
let boss;

beforeEach(async () => {
  reset();
  Object.assign(process.env, { NEXTAUTH_URL: 'https://www.manchestergents.com', NEXTAUTH_SECRET: 'x' });
  const JOINED = new Date();
  boss = await db.user.create({ data: { id: 'boss', role: 'ADMIN', firstName: 'Graham', email: 'boss@example.com', emailVerifiedAt: JOINED, emailNews: false } });
  const people = [
    { id: 'yes', email: 'yes@example.com', firstName: 'Kit', emailNews: true },
    { id: 'no', email: 'no@example.com', firstName: 'Sam', emailNews: false }
  ];
  const real = db.user.findMany;
  db.user.findMany = async (args) => {
    const { where } = args;
    if (!where?.pushTokens) return real === db.user.findMany ? [] : people.map(({ id }) => ({ id }));
    return people.filter((p) => where.id.in.includes(p.id) && (where.emailNews === undefined || p.emailNews === where.emailNews));
  };
  db.event = { ...db.event, findUnique: async () => ({ id: 'ev', slug: 'social', title: 'January Social', startTime: new Date('2027-01-15T19:00:00Z'), location: 'The Lodge' }) };
  db.eventSignup = { ...db.eventSignup, findMany: async () => people.map((p) => ({ userId: p.id })) };
  db.chatRoom = { upsert: async () => ({ id: 'room' }), update: async () => ({}) };
  db.chatMessage = { ...db.chatMessage, create: async () => ({ id: 'm', createdAt: JOINED }) };
  db.notification = { createMany: async () => ({ count: 0 }) };
  db.announcement = { create: async ({ data }) => ({ id: 'a', ...data }) };
});

const post = async (body) => call(announce, { body: { title: 'Hello', body: 'Some words', email: true, ...body }, token: await appToken(boss) });

test('club news: only those who said yes, with a way to stop them', async () => {
  const res = await post({ audience: 'ALL' });
  assert.equal(res.status, 200);
  assert.deepEqual(mail.map((m) => m.to), ['yes@example.com']);
  assert.match(mail[0].text, /Turn them off/);
  assert.ok(mail[0].headers['List-Unsubscribe']);
  // No news sender on this copy of the site: the ordinary mail server, as before.
  assert.deepEqual(mailHosts, ['smtp.invalid']);
  assert.equal(mail[0].headers['X-SES-TENANT'], undefined);
});

test('about a night they’ve booked: everyone going, and no “turn them off”', async () => {
  const res = await post({ audience: 'GOING', eventId: 'ev' });
  assert.equal(res.status, 200);
  assert.deepEqual(mail.map((m) => m.to).sort(), ['no@example.com', 'yes@example.com']);
  for (const m of mail) {
    assert.doesNotMatch(m.text + m.html, /Turn them off/);
    assert.equal(m.headers, undefined);
  }
});

test('off until they say yes, for new members and everyone here before', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('prisma/schema.prisma'), /emailNews +Boolean +@default\(false\)/);
  const sql = read('prisma/migrations/20261223220000_email_news_opt_in/migration.sql');
  assert.match(sql, /SET DEFAULT false/);
  assert.match(sql, /UPDATE "User" SET "emailNews" = false/);
});
