import prisma from './prisma';

// Health of the services the site depends on (both on the N100): the database
// and Pinstripe (photos). Used by /api/health, and later by the Cloudflare
// Worker to switch the site into maintenance mode.

const TIMEOUT_MS = 2000;

function withTimeout(promise, ms = TIMEOUT_MS) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

async function timed(check) {
  const started = Date.now();
  try {
    await withTimeout(check());
    return { ok: true, ms: Date.now() - started };
  } catch (error) {
    const known = ['timeout', 'not configured'].includes(error?.message);
    return { ok: false, ms: Date.now() - started, error: known ? error.message : 'unreachable' };
  }
}

function pinstripeBase() {
  return (process.env.PINSTRIPE_API_URL || process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
}

export async function checkHealth() {
  const [database, photos] = await Promise.all([
    timed(() => prisma.$queryRaw`SELECT 1`),
    timed(async () => {
      const base = pinstripeBase();
      if (!base) throw new Error('not configured');
      // Pinstripe has no health route: any answer below 500 means it's up.
      const res = await fetch(base, { method: 'HEAD', redirect: 'manual', cache: 'no-store' });
      if (res.status >= 500) throw new Error(`status ${res.status}`);
    })
  ]);
  const maintenance = isMaintenanceSwitchOn() || !database.ok;
  return { ok: !maintenance, maintenance, database, photos };
}

// Manual switch, e.g. during a prod migration: set MAINTENANCE_MODE=1.
export function isMaintenanceSwitchOn() {
  return ['1', 'true', 'on'].includes(String(process.env.MAINTENANCE_MODE || '').toLowerCase());
}

// Prisma errors that mean the database can't be reached (not a bad query).
const DB_DOWN_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

export function isDatabaseDown(error) {
  if (!error) return false;
  if (error.name === 'PrismaClientInitializationError') return true;
  if (error.name === 'PrismaClientRustPanicError') return true;
  return DB_DOWN_CODES.has(error.code) || DB_DOWN_CODES.has(error.errorCode);
}

export const MAINTENANCE_MESSAGE = 'Manchester Gents is down for maintenance. We’ll be back shortly.';
