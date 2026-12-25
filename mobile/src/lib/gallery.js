// Event photo galleries come straight from the Pinstripe API, the same way the
// website loads them. /api/v1/events/:id/gallery says which gallery to use.
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { api } from './api';
import { filePart } from './filePart';
import { onHiddenPhotos } from './hiddenPhotos';
import { fileExtension, imageExtension, isTextReply } from './imageType';
import { passFetch } from './passFetch';

const PAGE_SIZE = 60;

function galleryPath(g) {
  return `${g.apiBase}/api/sites/${encodeURIComponent(g.siteSlug)}/events/${encodeURIComponent(g.eventSlug)}`;
}

// A request to Pinstripe about a gallery, with the pass that came with its
// details. `gallery.newPass` says where to get another, for a gallery that isn't
// from /api/v1/events/:id/gallery. Kept per details, so never past a sign-out.
const senders = new WeakMap();
function send(gallery, url, init) {
  if (!senders.has(gallery)) {
    const newPass = gallery.newPass || (() => api.gallery(gallery.eventId, { assets: gallery.assets }).then((r) => r.gallery.pass));
    senders.set(gallery, passFetch(gallery.pass, newPass));
  }
  return senders.get(gallery)(url, init);
}

// URLs from one asset: grid, full-screen viewing, and the original (saving
// and sharing only). Pinstripe's own sizes are WebP, and its 400px thumb suits
// the grid.
function urls(a) {
  if (!a) return { thumb: null, medium: null, full: null, original: null };
  const local = a.provider === 'local';
  return {
    thumb: (local ? a.thumbUrl : a.mediumUrl) || a.displayUrl || a.thumbUrl || a.url,
    // 1080px: for big tiles and while the full-size photo loads.
    medium: a.mediumUrl || a.displayUrl || a.url,
    full: (local ? a.displayUrl : null) || a.url || a.displayUrl || a.mediumUrl,
    original: a.url || a.displayUrl || a.mediumUrl
  };
}

// assets[0] is on Pinstripe's CDN; assets[1] is the same files straight from
// Pinstripe, the backup if the CDN can't be reached.
export function normalise(photo) {
  const main = urls(photo.assets?.[0]);
  const backup = urls(photo.assets?.[1]);
  return {
    id: String(photo.id),
    thumb: main.thumb,
    medium: main.medium,
    backupMedium: backup.medium,
    full: main.full,
    original: main.original,
    backupOriginal: backup.original,
    backupThumb: backup.thumb,
    backupFull: backup.full,
    width: photo.width || null,
    height: photo.height || null,
    uploaderName: photo.uploaderName || '',
    takenAt: photo.takenAt || photo.createdAt,
    filename: photo.originalFilename || `${photo.id}.jpg`
  };
}

async function json(res) {
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.error || 'The gallery is unavailable right now.');
  return body.data;
}

export async function loadPhotos(gallery, page = 1, limit = PAGE_SIZE) {
  const params = new URLSearchParams({
    status: 'uploaded',
    page: String(page),
    limit: String(limit),
    createIfMissing: 'true',
    eventTitle: gallery.eventTitle,
    eventDate: gallery.eventDate
  });
  const data = await json(await send(gallery, `${galleryPath(gallery)}/photos?${params}`));
  const photos = (data.photos || []).map(normalise).filter((p) => p.thumb && p.full);
  return { photos, total: Number(data.total) || photos.length, hasMore: page * limit < (Number(data.total) || 0) };
}

// A past night with photos but no cover or featured photo shows its first
// photo on the shelf instead of the placeholder (L17). One small request per
// night, kept for a few minutes: the photo may be taken down.
const firstPhotos = new Map(); // eventId → { cover (a promise), until }
const FIRST_PHOTO_MS = 5 * 60_000;
onHiddenPhotos(() => firstPhotos.clear());
export function firstPhotoCover(eventId, getGallery) {
  const kept = firstPhotos.get(eventId);
  if (kept && Date.now() < kept.until) return kept.cover;
  const cover = getGallery(eventId)
    .then(({ gallery }) => loadPhotos(gallery, 1, 1))
    .then(({ photos }) =>
      photos[0] ? { url: photos[0].medium, focus: { x: 50, y: 50 }, mobileFocus: null, credit: null, source: 'featured', from: null } : null
    )
    .catch(() => {
      firstPhotos.delete(eventId);
      return null;
    });
  firstPhotos.set(eventId, { cover, until: Date.now() + FIRST_PHOTO_MS });
  return cover;
}

// Members can add photos, like on the website: a short-lived upload token
// from Pinstripe, then one multipart upload with the member's name attached.
// uploaderName: who the photos are credited to (asked before uploading).
export async function uploadPhotos(gallery, assets, onProgress, uploaderName) {
  const tokenRes = await send(gallery, `${gallery.apiBase}/api/public/upload-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteSlug: gallery.siteSlug, eventSlug: gallery.eventSlug })
  });
  const { token } = await json(tokenRes);
  onProgress?.(0.2);
  const form = new FormData();
  assets.forEach((asset, i) =>
    form.append('images[]', filePart({ uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg', fileName: asset.fileName || `photo-${Date.now()}-${i}.jpg` }))
  );
  form.append('uploaderName', uploaderName || gallery.uploaderName || 'Manchester Gents member');
  form.append('source', 'app');
  const result = await json(
    await fetch(`${galleryPath(gallery)}/photos/bulk-upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    })
  );
  onProgress?.(1);
  return result; // { succeeded, failed, total }
}

// Thrown when the member hasn't let the app add to Photos (see
// src/lib/saveBlocked.js for the message with a way to Settings).
export class SaveBlockedError extends Error {
  constructor() {
    super('To save photos, allow MCR Gents to add to your Photos.');
    this.code = 'save-blocked';
  }
}

// The photo itself, downloaded to the app's cache (the backup copy if the
// main one fails): for saving to Photos, and for sharing the picture rather
// than a link to the photo server (F6). Always the original upload, never
// the compressed copies the grid and viewer show. The file is named by what
// its bytes are (a PNG stays a PNG), and an error page is never kept.
export async function downloadPhoto(photo) {
  const dir = new Directory(Paths.cache, 'mg-photos');
  dir.create({ idempotent: true });
  const download = async (url) => {
    // A non-2xx reply rejects here (expo-file-system checks the status).
    const file = await File.downloadFileAsync(url, new File(dir, `${photo.id}.download`), { idempotent: true });
    let head = null;
    try {
      const handle = file.open();
      try {
        head = await handle.readBytes(64);
      } finally {
        handle.close();
      }
    } catch {
      // Unreadable: fall back to the photo's own file name below.
    }
    const ext = imageExtension(head) || (isTextReply(head) ? null : fileExtension(photo.filename) || 'jpg');
    if (!ext) {
      try {
        file.delete();
      } catch {}
      throw new Error('That photo couldn’t be downloaded. Try again in a moment.');
    }
    const named = new File(dir, `${photo.id}.${ext}`);
    await file.move(named, { overwrite: true });
    return file;
  };
  return download(photo.original).catch((error) => {
    if (!photo.backupOriginal) throw error;
    return download(photo.backupOriginal);
  });
}

// The photo under a readable name for the share sheet ("Manchester Gents
// photo 9.jpg"), not the photo server's id (N4).
// "2026 Summer Event 9.jpg": named after the night and the photo's number (N4).
export function shareFileName(title, number, ext = 'jpg') {
  const name = String(title || '')
    .replace(/[\/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${name || 'Manchester Gents photo'} ${number}.${ext}`;
}

export async function photoToShare(photo, number, title) {
  const file = await downloadPhoto(photo);
  const ext = (file.uri.match(/\.(\w+)$/)?.[1] || 'jpg').toLowerCase();
  const dir = new Directory(Paths.cache, 'mg-share');
  dir.create({ idempotent: true });
  const named = new File(dir, shareFileName(title, number, ext));
  await file.copy(named, { overwrite: true });
  return named;
}

export async function savePhotoToLibrary(photo) {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) throw new SaveBlockedError();
  const file = await downloadPhoto(photo);
  await MediaLibrary.Asset.create(file.uri);
}

// The photos the full-screen viewer (app/photos.js) pages through, set by the
// screen that opens it: the ones loaded so far, the gallery's total (so the
// viewer counts "1 of 79", not of the 60 loaded), a way to load the next
// page, and the night, for reporting a photo.
let viewerSession = { photos: [], index: 0, total: 0, loadMore: null, eventId: null, title: null };
export function openViewerSession(photos, index, { total, loadMore = null, eventId = null, title = null } = {}) {
  viewerSession = { photos, index, total: Math.max(total || 0, photos.length), loadMore, eventId, title };
}
export function getViewerSession() {
  return viewerSession;
}
