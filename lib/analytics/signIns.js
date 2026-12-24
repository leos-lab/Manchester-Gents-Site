// Noting who signs in where: one row per sign-in, with when it started, was last
// used and ended. Its random id goes in the member's own session. Counting never
// breaks a sign-in or holds one up, so nothing here throws.
import prisma from '@/lib/prisma';
import { APP_TOKEN_TTL_SECONDS } from '@/lib/appToken';
import { afterReply } from './afterReply';
import { runDaily } from './daily';
import { appCountingOn, countingOn } from './settings';

const LIMIT_MS = 1000;
const USED_EVERY_MS = 5 * 60 * 1000;
// What this instance has done lately, by sign-in id: when it noted its use, and
// what the app had said about itself by then; and when it looked for an old
// token's row.
const noted = new Map();
const looked = new Map();

// This id's entry, if it's under 5 minutes old. Older ones go.
function lately(done, id, now) {
  for (const [old, { at }] of done) {
    if (at <= now - USED_EVERY_MS) done.delete(old);
  }
  return done.get(id);
}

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
// `signedInAt`: if it wasn't just now.
export async function startSignIn({ userId, kind, osVersion = null, appVersion = null, id, signedInAt }) {
  if (!(kind === 'WEB' ? countingOn() : appCountingOn())) return null;
  return briefly('noting a sign-in', async (limit) => {
    if (await prisma.signInOptOut.findUnique({ where: { userId } })) return null;
    // Their session won't know this row, so it's better not made.
    if (limit.passed) return null;
    try {
      const row = await prisma.signIn.create({ data: { ...(id ? { id } : {}), userId, kind, osVersion, appVersion, ...(signedInAt ? { signedInAt } : {}) } });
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

// Finds a row whose `key` isn't `value`. In SQL an empty one is neither equal nor
// unequal, so it's asked for by name (`kind` is never empty).
const differs = ([key, value]) => (value === null || key === 'kind' ? [{ [key]: { not: value } }] : [{ [key]: null }, { [key]: { not: value } }]);

// At most every 5 minutes for each row, unless what the app says isn't what's
// saved. The query decides, as other instances note the same rows; the memory only
// saves asking. "Off" is asked every time: another instance may have saved versions
// since. An ended row stays as it was, and one that has gone (a deleted member's)
// is simply not found.
async function markUsed({ id, userId }, said) {
  const now = Date.now();
  const last = lately(noted, id, now);
  const isOff = said.osVersion === null;
  if (last && !isOff && Object.keys(said).every((key) => said[key] === last.said[key])) return;
  noted.set(id, { at: now, said: { ...last?.said, ...said } });
  try {
    await prisma.signIn.updateMany({
      where: { id, ...(userId ? { userId } : {}), endedAt: null, OR: [{ lastUsedAt: { lte: new Date(now - USED_EVERY_MS) } }, ...Object.entries(said).flatMap(differs)] },
      data: { lastUsedAt: new Date(now), ...said }
    });
  } catch (error) {
    noted.delete(id); // not saved, so the next request tries again
    throw error;
  }
}

// A signed-in request, noted after the reply. `app` is what the app says about
// itself (appAbout), null for the website; the app's also come with whose it is.
// A website session from before sign-ins were noted has no id. The daily job runs
// whatever happens, as it also deletes what's too old to keep; only the apps'
// requests wait until the apps are counted.
export function noteUse({ id, userId, app }) {
  if (app && !appCountingOn()) return;
  if (id && countingOn()) afterReply(() => markUsed({ id, userId }, app ? saidBy(app) : {}));
  afterReply(() => runDaily());
}

// The app is open with a token that has no `sid`: its row is made, after the
// reply, if there isn't one. An ended row is still there, so it stays ended.
// `issuedAt`: when the token was given out, in seconds, which is when they signed
// in (or the app last renewed it). Left out if no token of ours could say it.
export function noteOldSignIn({ id, userId, app, issuedAt }) {
  if (!id) return; // null while the apps aren’t counted
  afterReply(async () => {
    const now = Date.now();
    if (lately(looked, id, now)) return;
    looked.set(id, { at: now });
    if (await prisma.signIn.findUnique({ where: { id } })) return;
    const age = now / 1000 - issuedAt;
    const isRight = Number.isInteger(issuedAt) && age >= 0 && age <= APP_TOKEN_TTL_SECONDS;
    await startSignIn({ userId, ...app, id, signedInAt: isRight ? new Date(issuedAt * 1000) : undefined });
  });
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
