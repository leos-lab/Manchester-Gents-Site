#!/usr/bin/env node
// Once for each copy of the site: reference photos cropped on the website used
// to be saved as circles on a see-through square, which get black corners as a
// profile photo. For each, this finds the same square in the full photo and
// saves that instead, with real corners.
//
//   node scripts/square-reference-photos.mjs          says how many, changes nothing
//   node scripts/square-reference-photos.mjs --yes    does it, and writes what it
//                                                     changed to a file here
//   node scripts/square-reference-photos.mjs --undo FILE --yes    puts them back
//   node scripts/square-reference-photos.mjs --tidy FILE --yes    deletes the old
//                                                     circles, once you're happy
//
// Needs DATABASE_URL, PINSTRIPE_API_URL, PINSTRIPE_MANAGEMENT_TOKEN and
// NEXT_PUBLIC_PINSTRIPE_SITE_SLUG of the same copy, all given here: it stops if
// the database and the photo site are different copies. Run it from a computer
// (Workers can't process images), after the website that saves squares is live.
// Safe to run again. Photos stay in memory, and nobody's name is printed.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findCrop, squareFrom } from './lib/findCrop.mjs';

const PREFIX = 'pinstripe:';
const idOf = (ref) => (ref?.startsWith(PREFIX) ? ref.slice(PREFIX.length) : null);

// photos: { read(id, variant) → { type, bytes }, upload(memberId, bytes) → id }
// Returns { circles, changes: [{ userId, from, to }], unmatched, failed }.
// onChange(changes) is told of each change before it's made; if it can't note
// it down, everything stops there.
export async function squareReferencePhotos(db, photos, { yes = false, onChange = () => {} } = {}) {
  const members = await db.user.findMany({
    where: { NOT: [{ profilePhotoUrl: null }, { profilePhotoOriginalUrl: null }] },
    select: { id: true, profilePhotoUrl: true, profilePhotoOriginalUrl: true }
  });
  const result = { circles: 0, changes: [], unmatched: 0, failed: 0 };
  const noted = []; // also any that then failed: undoing those does nothing
  for (const { id: userId, profilePhotoUrl: from, profilePhotoOriginalUrl: whole } of members) {
    if (!idOf(from) || !idOf(whole) || from === whole) continue;
    let to;
    try {
      const crop = await photos.read(idOf(from), 'display');
      if (crop.type !== 'image/png') continue; // already square
      result.circles += 1;
      const original = await photos.read(idOf(whole), 'original');
      const place = await findCrop(original.bytes, crop.bytes);
      if (!place) {
        result.unmatched += 1;
        continue;
      }
      if (!yes) {
        result.changes.push({ userId, from, to: null });
        continue;
      }
      to = `${PREFIX}${await photos.upload(userId, await squareFrom(original.bytes, place))}`;
    } catch (error) {
      result.failed += 1;
      console.error(`One couldn’t be done (${error.message}). It’s as it was.`);
      continue;
    }
    noted.push({ userId, from, to });
    onChange(noted);
    try {
      // Unless they've changed it themselves meanwhile.
      const { count } = await db.user.updateMany({ where: { id: userId, profilePhotoUrl: from }, data: { profilePhotoUrl: to } });
      if (!count) continue;
      result.changes.push({ userId, from, to });
    } catch (error) {
      result.failed += 1;
      console.error(`One couldn’t be done (${error.message}). It’s as it was.`);
    }
  }
  return result;
}

// dev, uat or live, from a database's name or a photo site's.
const copyOf = (name) => String(name).match(/[-_](dev|uat)$/)?.[1] || 'live';
export const sameCopy = (database, site) => copyOf(database) === copyOf(site);

// Puts the circles back, for whoever still has the square this made.
export async function undoSquares(db, changes) {
  let back = 0;
  for (const { userId, from, to } of changes) {
    back += (await db.user.updateMany({ where: { id: userId, profilePhotoUrl: to }, data: { profilePhotoUrl: from } })).count;
  }
  return back;
}

// The old circles nobody uses any more.
export async function unusedCircles(db, changes) {
  const unused = [];
  for (const { from } of changes) {
    const used = await db.user.count({ where: { OR: [{ profilePhotoUrl: from }, { profilePhotoOriginalUrl: from }] } });
    if (!used) unused.push(idOf(from));
  }
  return unused;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const yes = process.argv.includes('--yes');
  const fileAfter = (flag) => (process.argv.includes(flag) ? JSON.parse(readFileSync(process.argv[process.argv.indexOf(flag) + 1], 'utf8')) : null);
  const undo = fileAfter('--undo');
  const tidy = fileAfter('--tidy');
  // As given to this command, before anything reads a .env file.
  const given = { ...process.env };
  const missing = ['DATABASE_URL', 'PINSTRIPE_API_URL', 'PINSTRIPE_MANAGEMENT_TOKEN', 'NEXT_PUBLIC_PINSTRIPE_SITE_SLUG'].filter((key) => !given[key]);
  if (missing.length) {
    console.error(`Set ${missing.join(', ')} first.`);
    process.exit(1);
  }
  const { createPrismaClient } = await import('../lib/prisma.js');
  const { deleteMemberPhoto, memberPhotoFileUrl, uploadMemberPhoto } = await import('../lib/pinstripeMedia.js');
  const photos = {
    async read(id, variant) {
      const res = await fetch(memberPhotoFileUrl(id, variant, 60));
      if (!res.ok) throw new Error(`the photo service answered ${res.status}`);
      return { type: res.headers.get('content-type')?.split(';')[0], bytes: Buffer.from(await res.arrayBuffer()) };
    },
    upload: async (memberId, buffer) => (await uploadMemberPhoto(memberId, 'private', { buffer, filename: 'profile-cropped.jpg', mimeType: 'image/jpeg' })).id
  };
  const db = createPrismaClient();
  try {
    const [{ name }] = await db.$queryRawUnsafe('SELECT current_database()::text AS name');
    const site = given.NEXT_PUBLIC_PINSTRIPE_SITE_SLUG;
    console.log(`Database: ${name}. Photo site: ${site}.`);
    if (!sameCopy(name, site)) throw new Error('Those are different copies of the site, so nothing was done.');
    if (undo) {
      console.log(yes ? `${await undoSquares(db, undo)} put back.` : `${undo.length} to put back. Add --yes to do it.`);
    } else if (tidy) {
      const unused = await unusedCircles(db, tidy);
      if (yes) for (const id of unused) await deleteMemberPhoto(id);
      console.log(yes ? `${unused.length} old circles deleted.` : `${unused.length} old circles to delete, for good. Add --yes to do it.`);
    } else {
      const file = `square-reference-photos-${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      // Before each one, so a stop halfway can still be undone.
      if (yes) writeFileSync(file, '[]');
      const { circles, changes, unmatched, failed } = await squareReferencePhotos(db, photos, { yes, onChange: (all) => writeFileSync(file, JSON.stringify(all)) });
      if (yes && !changes.length && !failed) rmSync(file);
      console.log(`${circles} circles: ${changes.length} ${yes ? 'now square' : 'can be made square'}, ${unmatched} not found in the full photo, ${failed} couldn’t be read.`);
      console.log(yes ? (changes.length ? `To undo or tidy up later, keep ${file}.` : 'Nothing changed.') : 'Nothing changed: add --yes to do it.');
      if (unmatched) console.log('Those not found are left alone. As a profile photo, the website uses their full photo.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
