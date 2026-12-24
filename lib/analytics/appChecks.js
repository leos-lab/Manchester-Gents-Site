// Which update each copy of the app is on, as the update server saw it
// (update-server/src/checks.js). A copy is known by a one-way code, and nothing
// here is linked to a member.
import prisma from '@/lib/prisma';

const MOST = 500; // checks, or updates, in one body
const MOST_FAILED = 10;
const MOST_MESSAGE = 500;

const INSTALL = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// As the update server allows them (isRuntimeVersion in update-server/src/keys.js).
const RUNTIME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

const isText = (value, pattern) => typeof value === 'string' && pattern.test(value);
const isUuid = (value) => isText(value, UUID);
const isPlatform = (value) => value === 'ios' || value === 'android';
const isRuntime = (value) => isText(value, RUNTIME) && !value.includes('..');

// The date, or null. Date itself takes 30 February as 2 March.
function time(value) {
  if (!isText(value, TIME)) return null;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value.slice(0, 19)) ? date : null;
}

// Cut by whole characters, without what the database would refuse.
const cut = (text) => Array.from(text.replaceAll('\0', '').toWellFormed()).slice(0, MOST_MESSAGE).join('');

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
  return { id: id.toLowerCase(), platform, runtimeVersion, publishedAt: published, message: cut(message) };
}

// What can be saved of what was sent, or null if it isn't the right shape. A bad
// entry is left out on its own; a copy that's there twice is as it was last.
export function tidyAppChecks(body) {
  const { checks, updates } = body || {};
  if (![checks, updates].every((list) => Array.isArray(list) && list.length <= MOST)) return null;
  return {
    checks: [...new Map(checks.map(tidyCheck).filter(Boolean).map((check) => [check.id, check])).values()],
    updates: updates.map(tidyUpdate).filter(Boolean)
  };
}

// A few queries however many checks there are. Each step can be done again, so a
// batch that's only half saved does no harm.
export async function saveAppChecks({ checks, updates }) {
  const now = new Date();
  // One already known keeps what was first said of it.
  if (updates.length) await prisma.appUpdate.createMany({ data: updates, skipDuplicates: true });
  if (!checks.length) return;
  await prisma.appInstall.createMany({ data: checks.map((check) => ({ ...check, firstSeenAt: now, lastSeenAt: now })), skipDuplicates: true });

  // Most copies say the same as many others, so they're brought up to date together.
  const alike = new Map();
  for (const { id, ...state } of checks) {
    const key = JSON.stringify(state);
    if (!alike.has(key)) alike.set(key, { state, ids: [] });
    alike.get(key).ids.push(id);
  }
  for (const { state, ids } of alike.values()) {
    await prisma.appInstall.updateMany({ where: { id: { in: ids } }, data: { ...state, lastSeenAt: now } });
  }

  // When each copy was first seen on each update it has run.
  const seen = checks.filter((check) => check.updateId && !check.builtIn).map(({ id, updateId }) => ({ installId: id, updateId, firstSeenAt: now }));
  if (seen.length) await prisma.appInstallUpdate.createMany({ data: seen, skipDuplicates: true });
}
