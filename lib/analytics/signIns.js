// Noting who signs in where: one row per sign-in, with when it started, was last
// used and ended. Its random id goes in the member's own session. Counting never
// breaks a sign-in or holds one up, so nothing here throws.
import prisma from '@/lib/prisma';
import { afterReply } from './afterReply';
import { runDaily } from './daily';
import { appCountingOn, countingOn } from './settings';

const LIMIT_MS = 1000;
const USED_EVERY_MS = 5 * 60 * 1000;
// id → when this instance last noted its use, and what the app had said about
// itself by then. Oldest first.
const noted = new Map();

// Only the kind of error: its message could hold what was being saved.
const failed = (what, error) => console.error(`Analytics: ${what} failed`, error?.code || error?.name);

// The work's answer, or null if it fails or takes too long: a stuck database
// can't hold anyone up. `limit.passed` tells the work that nobody's waiting; it
// carries on after the reply.
async function briefly(what, work) {
  const limit = { passed: false };
  let timer;
  const tooLong = new Promise((resolve) => {
    timer = setTimeout(() => {
      limit.passed = true;
      failed(what, { name: 'TimeoutError' });
      afterReply(() => answer);
      resolve(null);
    }, LIMIT_MS);
  });
  // Its own catch, so failing after the limit is handled too.
  const answer = (async () => work(limit))().catch((error) => {
    failed(what, error);
    return null;
  });
  try {
    return await Promise.race([answer, tooLong]);
  } finally {
    clearTimeout(timer);
  }
}

// The new row's id, or null: counting is off, they asked us not to, or it
// failed. With `id`, that row is made once, and asking again gives the same id.
export async function startSignIn({ userId, kind, osVersion = null, appVersion = null, id }) {
  if (!(kind === 'WEB' ? countingOn() : appCountingOn())) return null;
  return briefly('noting a sign-in', async (limit) => {
    if (await prisma.signInOptOut.findUnique({ where: { userId } })) return null;
    // Their session won't know this row, so it's better not made.
    if (limit.passed) return null;
    try {
      const row = await prisma.signIn.create({ data: { ...(id ? { id } : {}), userId, kind, osVersion, appVersion } });
      // Saved too late for their session to know it. One with a given id is
      // found again by the next request that asks.
      if (limit.passed && !id) await prisma.signIn.deleteMany({ where: { id: row.id } });
      return row.id;
    } catch (error) {
      if (!id || error?.code !== 'P2002') throw error;
      // Already made, by a request at the same time or an earlier one.
      const made = await prisma.signIn.findUnique({ where: { id } });
      return made?.userId === userId ? id : null;
    }
  });
}

// The parts of the row that this request tells us. An older copy of the app
// doesn't give its versions, so the saved ones stay; "off" clears them.
function saidBy({ kind, osVersion, appVersion, off }) {
  if (off) [osVersion, appVersion] = [null, null];
  return {
    ...(kind !== 'APP' ? { kind } : {}),
    ...(off || osVersion ? { osVersion } : {}),
    ...(off || appVersion ? { appVersion } : {})
  };
}

// At most every 5 minutes, unless the app says something new, which is saved at
// once. An ended row stays as it was, and one that has gone (a deleted member's)
// is simply not found.
async function markUsed(id, said) {
  const now = Date.now();
  const before = now - USED_EVERY_MS;
  for (const [old, { at }] of noted) {
    if (at > before) break;
    noted.delete(old);
  }
  const last = noted.get(id);
  const isNew = Object.keys(said).some((key) => said[key] !== last?.said[key]);
  if (last && !isNew) return;
  noted.delete(id); // so it goes to the end
  noted.set(id, { at: now, said: { ...last?.said, ...said } });
  await prisma.signIn.updateMany({
    where: { id, endedAt: null, ...(isNew ? {} : { lastUsedAt: { lte: new Date(before) } }) },
    data: { lastUsedAt: new Date(now), ...said }
  });
}

// A signed-in request, noted after the reply. `app` is what the app says about
// itself (appAbout), null for the website. A session from before sign-ins were
// noted has no id. The daily job runs whatever happens, as it also deletes what's
// too old to keep; only the apps' requests wait until the apps are counted.
export function noteUse({ id, app }) {
  if (app && !appCountingOn()) return;
  if (id && countingOn()) afterReply(() => markUsed(id, app ? saidBy(app) : {}));
  afterReply(() => runDaily());
}

// Prisma takes a missing id as "every row", hence the checks here and below.
export async function endSignIn(id) {
  if (!id) return;
  await briefly('ending a sign-in', () => prisma.signIn.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date() } }));
}

// This member's, except `keepId`; without `userId`, everyone's.
export async function endSignIns({ userId, keepId }) {
  const where = { endedAt: null, ...(userId ? { userId } : {}), ...(keepId ? { id: { not: keepId } } : {}) };
  await briefly('ending sign-ins', () => prisma.signIn.updateMany({ where, data: { endedAt: new Date() } }));
}

// For an account that's no longer that person's: their sign-ins, and their
// choice not to have them kept. No time limit: these have to go.
export async function forgetSignIns(userId) {
  if (!userId) return;
  for (const forget of [() => prisma.signIn.deleteMany({ where: { userId } }), () => prisma.signInOptOut.deleteMany({ where: { userId } })]) {
    try {
      await forget();
    } catch (error) {
      failed('forgetting sign-ins', error);
    }
  }
}
