#!/usr/bin/env node
// Launch day, live only: members from before the email check were marked as
// confirmed without being asked (migration 20261222120000). This clears that,
// so each confirms their address the next time they sign in.
//
//   node scripts/ask-to-confirm-email.mjs          says how many, changes nothing
//   node scripts/ask-to-confirm-email.mjs --yes    does it
//   node scripts/ask-to-confirm-email.mjs --undo --yes
//                                                  lets in, unasked, those still
//                                                  to confirm (if email breaks)
//
// Needs DATABASE_URL. Safe to run again: whoever has confirmed for themselves
// isn't asked twice. Never for dev or UAT: every email there goes to one test
// inbox, so beta testers would be locked out.
import { pathToFileURL } from 'node:url';

const DATABASE = 'manchester_gents_prod';
// Placeholders can't sign in, and confirm when they join.
const MEMBERS = 'NOT "isPlaceholder" AND NOT "isTest"';
// Both dates were copied from createdAt by that migration, and only by it.
const ASK = `${MEMBERS} AND "emailVerifiedAt" = "createdAt"`;
const LET_IN = `${MEMBERS} AND "emailVerifiedAt" IS NULL AND "welcomeEmailSentAt" = "createdAt"`;

// db: a Prisma client. Returns { found, changed }.
export async function askToConfirm(db, { yes = false, undo = false } = {}) {
  const [{ name }] = await db.$queryRawUnsafe('SELECT current_database()::text AS name');
  if (name !== DATABASE) throw new Error(`This is only for ${DATABASE}, and DATABASE_URL is ${name}. Nothing was changed.`);
  const where = undo ? LET_IN : ASK;
  const [{ count }] = await db.$queryRawUnsafe(`SELECT count(*)::int AS count FROM "User" WHERE ${where}`);
  if (!yes) return { found: count, changed: 0 };
  const changed = await db.$executeRawUnsafe(`UPDATE "User" SET "emailVerifiedAt" = ${undo ? '"createdAt"' : 'NULL'} WHERE ${where}`);
  return { found: count, changed };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const yes = process.argv.includes('--yes');
  const undo = process.argv.includes('--undo');
  const { createPrismaClient } = await import('../lib/prisma.js');
  const db = createPrismaClient();
  try {
    const { found, changed } = await askToConfirm(db, { yes, undo });
    const what = undo ? 'let in without confirming' : 'asked to confirm their email when they next sign in';
    console.log(yes ? `${changed} members will be ${what}.` : `${found} members would be ${what}. Nothing changed: add --yes to do it.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
