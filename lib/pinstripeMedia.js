// Server-only: member photos in Pinstripe (avatars + private reference photos).
// Tokens are signed with a key derived from PINSTRIPE_MANAGEMENT_TOKEN.
// Keep in sync with Pinstripe-API src/lib/mediaTokens.js.
import crypto from 'node:crypto';
import { PINSTRIPE_SITE_SLUG } from './pinstripe.js';

const KEY_CONTEXT = 'pinstripe-member-media-v1';

export function pinstripeApiBase() {
  return (process.env.PINSTRIPE_API_URL || process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');
}

function managementToken() {
  const token = process.env.PINSTRIPE_MANAGEMENT_TOKEN || process.env.API_TOKEN;
  if (!token || !pinstripeApiBase()) {
    const err = new Error('Pinstripe is not configured (PINSTRIPE_API_URL / PINSTRIPE_MANAGEMENT_TOKEN).');
    err.status = 503;
    throw err;
  }
  return token;
}

export function signMediaToken(claims) {
  const key = crypto.createHmac('sha256', managementToken()).update(KEY_CONTEXT).digest();
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

// Direct-upload details for a client (app or browser) to send one photo to Pinstripe.
export function memberUploadTarget(memberRef, kind, ttlSeconds = 15 * 60) {
  return {
    url: `${pinstripeApiBase()}/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/members/${encodeURIComponent(memberRef)}/photos`,
    token: signMediaToken({
      p: 'member-upload',
      site: PINSTRIPE_SITE_SLUG,
      member: memberRef,
      kind,
      exp: Date.now() + ttlSeconds * 1000
    }),
    kind,
    field: 'file'
  };
}

// Short-lived URL that serves the photo straight from Pinstripe's disk.
export function memberPhotoFileUrl(photoId, variant = 'display', ttlSeconds = 10 * 60) {
  const token = signMediaToken({ p: 'member-view', id: photoId, v: variant, exp: Date.now() + ttlSeconds * 1000 });
  return `${pinstripeApiBase()}/api/member-photos/${encodeURIComponent(photoId)}/file?t=${token}`;
}

const SOON = 15_000;
async function manage(path, init = {}) {
  const res = await fetch(`${pinstripeApiBase()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${managementToken()}`, ...(init.headers || {}) },
    cache: 'no-store'
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const err = new Error(json?.error || `Pinstripe request failed (${res.status})`);
    err.status = res.status === 404 || res.status === 403 ? res.status : 502;
    throw err;
  }
  return json?.data;
}

// Makes a night's gallery (or its promo one) if it isn't there yet, and keeps
// its name and date in step with the night's. Pinstripe takes this from the
// websites' servers only, so the pages and app routes that show a gallery call
// it first: photos can't be uploaded to one that doesn't exist. Resolves false,
// never throws or takes long: the photos already there still show. One that's
// ready is left for ten minutes, so page views don't add up.
const readyGalleries = new Map(); // what was asked for → when
const READY_FOR = 10 * 60 * 1000;
export async function ensureGallery(slug, { title, date } = {}) {
  const day = date ? new Date(date) : null;
  const params = new URLSearchParams({ createIfMissing: 'true', status: 'uploaded', limit: '1', eventTitle: title || slug });
  if (day && !Number.isNaN(day.getTime())) params.set('eventDate', day.toISOString().slice(0, 10));
  const key = `${slug}?${params}`;
  if (Date.now() - readyGalleries.get(key) < READY_FOR) return true;
  try {
    await manage(`/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/events/${encodeURIComponent(slug)}/photos?${params}`, {
      signal: AbortSignal.timeout(4000)
    });
    readyGalleries.set(key, Date.now());
    return true;
  } catch (err) {
    console.warn(`[gallery] ${slug} could not be made ready: ${err.message}`);
    return false;
  }
}

export function getMemberPhoto(photoId) {
  return manage(`/api/member-photos/${encodeURIComponent(photoId)}`, { signal: AbortSignal.timeout(SOON) });
}

// Changes pass ?site so Pinstripe refuses photos from another site: dev and
// UAT can show the live site's photos but must never change them.
const ownPhotoPath = (photoId) =>
  `/api/member-photos/${encodeURIComponent(photoId)}?site=${encodeURIComponent(PINSTRIPE_SITE_SLUG)}`;

export function reassignMemberPhoto(photoId, memberRef) {
  return manage(ownPhotoPath(photoId), {
    method: 'PATCH',
    signal: AbortSignal.timeout(SOON),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberRef })
  });
}

// A photo from the live site (seen on dev/UAT) is left alone: the caller just
// stops using it.
export async function deleteMemberPhoto(photoId) {
  try {
    return await manage(ownPhotoPath(photoId), { method: 'DELETE', signal: AbortSignal.timeout(SOON) });
  } catch (err) {
    if (err.status === 403) return { id: photoId, deleted: false };
    throw err;
  }
}

export function deleteAllMemberPhotos(memberRef) {
  return manage(
    `/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/members/${encodeURIComponent(memberRef)}`,
    { method: 'DELETE' }
  );
}

// ---- One gallery photo ----

const galleryPhotoPath = (photoId) => `/api/photos/${encodeURIComponent(photoId)}`;
const SOONER = 5000; // someone is waiting for the answer

// What the service knows about it: { id, status, uploaderName, createdAt, site: { slug }, event: { title } }.
export function getGalleryPhoto(photoId) {
  return manage(galleryPhotoPath(photoId), { signal: AbortSignal.timeout(SOONER) });
}

// It leaves every gallery, and its files stay in storage. Its addresses stop
// working, though the CDN may keep a size someone opened for up to an hour.
// Refused (403) for another site's photo.
export function hideGalleryPhoto(photoId) {
  return manage(`${galleryPhotoPath(photoId)}?site=${encodeURIComponent(PINSTRIPE_SITE_SLUG)}`, { method: 'DELETE', signal: AbortSignal.timeout(SOON) });
}

// The photos showing in a gallery that were added since then, newest first.
export async function galleryPhotosSince(eventSlug, since) {
  const photos = [];
  for (let page = 1; ; page += 1) {
    const list = `/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/events/${encodeURIComponent(eventSlug)}/photos?status=uploaded&limit=200&page=${page}`;
    const { photos: more, total } = await manage(list, { signal: AbortSignal.timeout(SOON) });
    photos.push(...more);
    if (!more.length || photos.length >= total || new Date(more.at(-1).createdAt) < since) return photos.filter((photo) => new Date(photo.createdAt) >= since);
  }
}

// The file as it was added. It's open to anyone with the address until the
// photo is hidden, and then to nobody.
export const galleryPhotoFileUrl = (photoId) => `${pinstripeApiBase()}${galleryPhotoPath(photoId)}/file`;

// Adds a photo again to the gallery it was in, as the service can't show a
// hidden one again. `photo` is what getGalleryPhoto said about the first one.
// The new one has another id, and goes first in the gallery; it keeps the name
// of who added it, and the day it's shown with.
export async function uploadGalleryPhoto({ event, originalFilename, uploaderName, takenAt, createdAt, source }, { buffer, mimeType }) {
  // The service takes gallery photos only with a token for that gallery.
  const { token } = await manage('/api/public/upload-token', {
    method: 'POST',
    signal: AbortSignal.timeout(SOON),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteSlug: PINSTRIPE_SITE_SLUG, eventSlug: event.slug })
  });
  const form = new FormData();
  form.append('image', new Blob([buffer], { type: mimeType }), originalFilename || 'photo.jpg');
  if (uploaderName) form.append('uploaderName', uploaderName);
  if (takenAt || createdAt) form.append('takenAt', takenAt || createdAt);
  if (source) form.append('source', source);
  const added = await manage(`/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/events/${encodeURIComponent(event.slug)}/photos/upload`, {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  if (added.status !== 'uploaded') throw Object.assign(new Error('Pinstripe couldn’t read the photo.'), { status: 502 });
  return added;
}

// Server-side upload (used by the website's photo route and the migration script).
// The photo as a JPEG any browser can show; the service keeps nothing. Throws
// with status 400 and the service's words if it isn't a photo it can read.
export async function previewPhoto(file) {
  const form = new FormData();
  form.append('file', file, file.name || 'photo');
  const res = await fetch(`${pinstripeApiBase()}/api/photo-preview`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${managementToken()}` },
    body: form,
    cache: 'no-store'
  });
  if (res.ok) return res.arrayBuffer();
  const json = await res.json().catch(() => null);
  throw Object.assign(new Error(json?.error || `Pinstripe request failed (${res.status})`), { status: res.status === 400 ? 400 : 502 });
}

export async function uploadMemberPhoto(memberRef, kind, { buffer, filename, mimeType }) {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  return manage(
    `/api/sites/${encodeURIComponent(PINSTRIPE_SITE_SLUG)}/members/${encodeURIComponent(memberRef)}/photos`,
    { method: 'POST', body: form }
  );
}
