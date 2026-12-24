// Which update each copy of the app is on, as the update server saw it
// (update-server/src/checks.js). A copy is known by a one-way code, and nothing
// here is linked to a member.
import prisma from '@/lib/prisma';
import { cutText } from './clean';

const MOST = 500; // checks, or updates, in one body
const MOST_FAILED = 10;
const MOST_MESSAGE = 500;
const MOST_STATES = 50; // brought up to date from one body
const EARLIEST = Date.UTC(2020, 0, 1); // before there was an app

const INSTALL = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// As the update server allows them (isRuntimeVersion in update-server/src/keys.js).
const RUNTIME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

const isText = (value, pattern) => typeof value === 'string' && pattern.test(value);
const isUuid = (value) => isText(value, UUID);
const isPlatform = (value) => value === 'ios' || value === 'android';
const isRuntime = (value) => isText(value, RUNTIME) && !value.includes('..');

// The date from 2020 on, or null. Date itself takes 30 February as 2 March.
function time(value) {
  if (!isText(value, TIME)) return null;
  const date = new Date(value);
  // A date that isn't one has no time, so it's never past EARLIEST either.
  return date.getTime() >= EARLIEST && date.toISOString().startsWith(value.slice(0, 19)) ? date : null;
}

function tidyCheck(check) {
  const { install, platform, runtimeVersion, updateId, builtIn, onLatest, failed } = check || {};
  if (!isText(install, INSTALL) || !isPlatform(platform) || !isRuntime(runtimeVersion)) return null;
  if (updateId !== null && !isUuid(updateId)) return null;
  if (typeof builtIn !== 'boolean' || typeof onLatest !== 'boolean') return null;
  if (!Array.isArray(failed) || !failed.every(isUuid)) return null;
  return {
    id: install,
    platform,
    runtimeVersion,
    updateId: updateId && updateId.toLowerCase(),
    builtIn,
    onLatest,
    failedUpdateIds: failed.slice(0, MOST_FAILED).map((each) => each.toLowerCase())
  };
}

function tidyUpdate(update) {
  const { id, platform, runtimeVersion, publishedAt, message } = update || {};
  const published = time(publishedAt);
  if (!isUuid(id) || !isPlatform(platform) || !isRuntime(runtimeVersion) || !published || typeof message !== 'string') return null;
  return { id: id.toLowerCase(), platform, runtimeVersion, publishedAt: published, message: cutText(message, MOST_MESSAGE) };
}

// What can be saved of what was sent, or null if it isn't the right shape. A bad
// entry is left out on its own; a copy that's there twice is as it was last.
// `off`: the copies whose member has switched statistics off. An update server
// from before it doesn't send one.
export function tidyAppChecks(body) {
  const { checks, updates, off = [] } = body || {};
  if (![checks, updates, off].every((list) => Array.isArray(list) && list.length <= MOST)) return null;
  const good = checks.map(tidyCheck).filter(Boolean);
  const known = updates.map(tidyUpdate).filter(Boolean);
  const forget = off.filter((each) => isText(each, INSTALL));
  // Only how many: it shows if the two sides have drifted apart.
  const left = checks.length - good.length + (updates.length - known.length) + (off.length - forget.length);
  if (left) console.warn('Analytics: app check entries left out', left);
  const latest = new Map(good.map((check) => [check.id, check]));
  for (const id of forget) latest.delete(id);
  return { checks: [...latest.values()], updates: known, off: forget };
}

// Everything kept about these copies: what each has run goes with it (onDelete:
// Cascade). Their codes are the update server's own, made with its secret from an
// ID that only the phone knows, so nobody else can name one.
export async function forgetInstalls(ids) {
  if (ids.length) await prisma.appInstall.deleteMany({ where: { id: { in: ids } } });
}

// Few queries, as most copies say the same as many others: at most one for each
// of MOST_STATES different states, one for each runtime version among them, and
// three besides. Each step can be done again,
// so a batch that's only half saved does no harm.
export async function saveAppChecks({ checks, updates }) {
  const now = new Date();
  // One already known keeps what was first said of it.
  if (updates.length) await prisma.appUpdate.createMany({ data: updates, skipDuplicates: true });
  if (!checks.length) return;
  await prisma.appInstall.createMany({ data: checks.map((check) => ({ ...check, firstSeenAt: now, lastSeenAt: now })), skipDuplicates: true });

  // When each copy was first seen on each update it has run. Before the
  // states: take-up is the point, and a cut-off request loses what comes last.
  const seen = checks.filter((check) => check.updateId && !check.builtIn).map(({ id, updateId }) => ({ installId: id, updateId, firstSeenAt: now }));
  if (seen.length) await prisma.appInstallUpdate.createMany({ data: seen, skipDuplicates: true });

  // Those that say the same are brought up to date together.
  const alike = new Map();
  for (const { id, ...state } of checks) {
    const key = JSON.stringify(state);
    if (!alike.has(key)) alike.set(key, { state, ids: [] });
    alike.get(key).ids.push(id);
  }
  // The states most copies share go first. A copy whose state misses out keeps
  // what was saved, lastSeenAt and all, until it checks again.
  const states = [...alike.values()].sort((a, b) => b.ids.length - a.ids.length).slice(0, MOST_STATES);
  // A copy that has moved to another runtime version (a new store build) is first
  // seen on it now: that dates the runtime version (lib/analytics/sums/updates.js).
  // The two are saved together, so the same check again moves nothing.
  const runtimes = new Map();
  for (const { state, ids } of states) runtimes.set(state.runtimeVersion, [...(runtimes.get(state.runtimeVersion) || []), ...ids]);
  for (const [runtimeVersion, ids] of runtimes) {
    await prisma.appInstall.updateMany({ where: { id: { in: ids }, runtimeVersion: { not: runtimeVersion } }, data: { runtimeVersion, firstSeenAt: now } });
  }
  for (const { state, ids } of states) {
    await prisma.appInstall.updateMany({ where: { id: { in: ids } }, data: { ...state, lastSeenAt: now } });
  }
}
