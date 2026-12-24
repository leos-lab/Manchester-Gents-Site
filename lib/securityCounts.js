// How often people are turned away: wrong passwords, and requests over a rate
// limit. Counts for each ten minutes, and nothing about who: no address, no
// account, no browser. The portal's watcher reads them (/api/internal/security)
// and says when there are a lot. Nothing here slows or breaks a request.
import { createHmac } from 'node:crypto';
import prisma from '@/lib/prisma';
import { afterReply } from '@/lib/analytics/afterReply';
import { getDisplayName } from '@/lib/displayName';

export const KINDS = ['sign_in_failed', 'sign_in_blocked', 'sign_up_blocked', 'reset_blocked', 'upload_blocked'];
const WINDOW_MS = 10 * 60 * 1000;
const REPORT_MS = 2 * 60 * 60 * 1000;
// Counts are gathered for this long and written together, so a flood of
// requests isn't a flood of writes.
export const GATHER = { ms: 2000 };
// A Worker can stop a request's work part-way. After this long the next count
// doesn't wait for it.
const STUCK_MS = 30_000;

// Read on each call: Workers set the environment after modules load.
export const securityCountingOn = () => process.env.SECURITY_COUNTS === '1';

const waiting = new Map(); // "<start of the ten minutes> <kind>" -> how many
let writingSince = null;

async function write() {
  await new Promise((done) => setTimeout(done, GATHER.ms));
  const gathered = [...waiting];
  waiting.clear();
  writingSince = null;
  for (const [id, count] of gathered) {
    const [at, kind] = id.split(' ');
    await prisma.securityCount.upsert({ where: { id }, create: { id, at: new Date(at), kind, count }, update: { count: { increment: count } } });
  }
}

export function noteSecurity(kind, now = new Date()) {
  if (!KINDS.includes(kind)) throw new Error('That isn’t a kind of security count.');
  if (!securityCountingOn()) return;
  const id = `${new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS).toISOString()} ${kind}`;
  waiting.set(id, (waiting.get(id) || 0) + 1);
  const started = Date.now();
  if (writingSince !== null && started - writingSince < STUCK_MS) return;
  writingSince = started;
  afterReply(write);
}

// The last two hours, and who the admins are, so a new one is noticed however
// they were made. `ref` tells them apart without giving their id; `changes` goes
// up when their password does.
export async function securityReport({ stage, secret, now = new Date() }) {
  const windows = await prisma.securityCount.findMany({
    where: { at: { gte: new Date(now.getTime() - REPORT_MS) } },
    orderBy: { at: 'asc' },
    select: { at: true, kind: true, count: true }
  });
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN' },
    select: { id: true, sessionVersion: true, firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true }
  });
  return {
    madeAt: now,
    stage,
    counting: securityCountingOn(),
    windows,
    admins: admins.map((admin) => ({
      ref: createHmac('sha256', secret).update(admin.id).digest('hex').slice(0, 16),
      name: getDisplayName(admin),
      changes: admin.sessionVersion
    }))
  };
}
