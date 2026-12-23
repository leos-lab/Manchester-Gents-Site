import { after } from 'node:test';
import { execFileSync } from 'node:child_process';
import { ChatHub } from '../src/hub.js';
import { createStore } from '../src/store.js';
import { signChatToken } from '../src/token.js';
import { createShimPool } from './pgShim.js';

// TEST_DATABASE_URL runs against the real pg driver. Every test truncates the
// chat, user and event tables, so point it at a throwaway database branch only.
const TEST_URL = process.env.TEST_DATABASE_URL;
const PG = { host: process.env.PGHOST || '/home/claude/.pgtest', port: 5433, db: 'mg' };
export const SECRET = 'test-secret';
export const pool = TEST_URL
  ? new (await import('pg')).default.Pool({ connectionString: TEST_URL, max: 4 })
  : createShimPool(PG);
after(() => pool.end?.());

// Runs raw SQL and returns the first column of the last row, like psql -A -t.
export async function sql(q) {
  if (!TEST_URL) return execFileSync('psql', ['-X', '-q', '-A', '-t', '-h', PG.host, '-p', String(PG.port), '-U', 'postgres', PG.db, '-c', q]).toString().trim();
  const row = [].concat(await pool.query(q)).at(-1).rows?.at(-1);
  return row ? String(Object.values(row)[0]) : '';
}

// Everyone has confirmed their email (if the database has that yet): only
// then can they open chat.
export const CONFIRM_EMAILS = `DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'User' AND column_name = 'emailVerifiedAt') THEN
        UPDATE "User" SET "emailVerifiedAt" = now();
      END IF;
    END $$;`;

// Everyone has come in to the new app or website: only then can they be
// messaged, or mentioned in the community chat.
export const ON_THE_APP = 'UPDATE "User" SET "whatsNewSeenAt" = now();';

export function seed() {
  return sql(`TRUNCATE "User", "Event", "GlobalSetting", "ChatRoom", "LinkPreview", "WebPushSubscription", "HeldPhoto" CASCADE;
    INSERT INTO "GlobalSetting" ("key","value","updatedAt") VALUES ('sessionVersion','7',now()),
      ('readReceiptsFrom','2026-12-01T00:00:00Z',now());
    INSERT INTO "User" ("id","email","passwordHash","instagramHandle","firstName","lastName","shareFirstName","role","updatedAt") VALUES
      ('admin','a@x','x','manchester.gents','Leo','L',true,'ADMIN',now()),
      ('alex','b@x','x','alex','Alex','Smith',false,'MEMBER',now()),
      ('sam','c@x','x','sam','Sam',NULL,false,'MEMBER',now()),
      ('outsider','d@x','x','out','Olly',NULL,false,'MEMBER',now());
    INSERT INTO "Event" ("id","slug","title","startTime","updatedAt") VALUES ('ev1','lodge-jan','Lodge Social: January','2027-01-20 19:00',now());
    INSERT INTO "EventSignup" ("id","userId","eventId") VALUES ('s1','alex','ev1'),('s2','sam','ev1');
    INSERT INTO "PushToken" ("id","userId","token","platform","updatedAt") VALUES
      ('p1','sam','ExponentPushToken[sam]','ios',now()),
      ('p2','outsider','ExponentPushToken[olly]','android',now());
    ${CONFIRM_EMAILS} ${ON_THE_APP}`);
}

export function fakeConn() {
  const inbox = [];
  return { inbox, send: (m) => inbox.push(m), close() {}, last: (t) => [...inbox].reverse().find((m) => m.type === t) };
}

// requestPreview: a stand-in for the website's link previews (never the real
// one). sendWebPush: a stand-in for the browser pusher's toUsers. log:
// replaces the default, which fails the test on any logged error. The hub's
// timers wait for passTime(), which runs those due by then.
export async function setup({ requestPreview, sendWebPush, log } = {}) {
  await seed();
  const pushes = [];
  const store = createStore(pool);
  let timers = [];
  let now = 0;
  const passTime = async (ms) => {
    now += ms;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) await t.fn();
  };
  const hub = new ChatHub({
    store,
    setTimer: (fn, ms) => timers.push({ fn, at: now + ms }),
    secret: SECRET,
    sendPush: async (targets, msg) => pushes.push({ targets, msg }),
    requestPreview,
    sendWebPush,
    log: log || {
      error: (...a) => {
        throw new Error(a.join(' '));
      }
    }
  });
  const connect = async (userId, sv = '7') => {
    const c = fakeConn();
    hub.attach(c);
    await hub.handle(c, JSON.stringify({ type: 'auth', token: signChatToken({ sub: userId, sv, kind: 'chat' }, SECRET, 60) }));
    return c;
  };
  const say = (c, msg) => hub.handle(c, JSON.stringify(msg));
  return { hub, store, pushes, connect, say, passTime };
}
