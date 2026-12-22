'use client';

// A night's photos from Pinstripe, for admin pickers: [{ id, src, srcSet,
// thumb, width, height }] (as components/admin/PhotoPicker.js maps them).
// Galleries are fetched straight from Pinstripe, which allows this site, with
// the pass our server gave this admin for each one (lib/galleryPass.js).
import { newGalleryPass } from '@/lib/newGalleryPass';
import { passFetch } from '@/lib/passFetch';

const cache = new Map();

// One sender per gallery, so a new pass is fetched once. access:
//   pass     the gallery's pass, from the page
//   eventId  its night, to ask for a new one
//   assets   true for the night's promo gallery
const senders = new Map();
export function gallerySender(siteSlug, gallerySlug, { pass, eventId, assets = false } = {}) {
  const key = `${siteSlug}/${gallerySlug}`;
  if (!senders.has(key)) {
    const path = `/api/v1/admin/events/${encodeURIComponent(eventId)}/gallery-pass${assets ? '?assets=1' : ''}`;
    senders.set(key, passFetch(pass, () => newGalleryPass(path)));
  }
  return senders.get(key);
}

export function mapPhoto(p) {
  const a = p.assets?.[0] || {};
  const local = a.provider === 'local';
  return {
    id: String(p.id),
    src: local ? a.mediumUrl : a.mediumUrl || a.displayUrl || a.url,
    srcSet: local && a.displayUrl ? `${a.mediumUrl} 1080w, ${a.displayUrl} 2048w` : undefined,
    thumb: local ? a.thumbUrl || a.mediumUrl : a.mediumUrl || a.url,
    width: p.width || null,
    height: p.height || null,
    uploader: p.uploaderName || p.uploadedByName || p.photographer || null
  };
}

export async function fetchGallery(apiBase, siteSlug, gallerySlug, { limit = 100, fresh = false, ...access } = {}) {
  if (!apiBase || !gallerySlug) return [];
  const key = `${siteSlug}/${gallerySlug}/${limit}`;
  if (!fresh && cache.has(key)) return cache.get(key);
  const params = new URLSearchParams({ status: 'uploaded', page: '1', limit: String(limit) });
  const request = gallerySender(siteSlug, gallerySlug, access)(`${apiBase}/api/sites/${encodeURIComponent(siteSlug)}/events/${encodeURIComponent(gallerySlug)}/photos?${params}`, {
    cache: 'no-store'
  })
    .then((res) => res.json().catch(() => null).then((json) => ({ res, json })))
    .then(({ res, json }) => {
      // A gallery that doesn't exist yet is just empty.
      if (res.status === 404) return [];
      if (!json?.success) throw new Error(json?.error || 'The photos couldn’t be loaded.');
      return (json.data?.photos || []).map(mapPhoto).filter((p) => p.src);
    });
  cache.set(key, request);
  request.catch(() => cache.delete(key));
  return request;
}

const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 20 * 1024 * 1024;

// Upload photos to a gallery (the night's promo photos), as the old assets
// page did: a one-off upload token from Pinstripe, then a bulk upload. If the
// night's promo gallery isn't there (the photo service was away when the page
// opened), our server makes it when asked for the night's cover options.
export async function uploadToGallery(apiBase, siteSlug, gallerySlug, files, uploaderName, eventId, pass) {
  const list = Array.from(files || []);
  if (!list.length) return 0;
  if (list.some((f) => !ACCEPTED.has(f.type) || f.size > MAX_BYTES)) {
    throw new Error('Use JPG, PNG, WebP or GIF photos under 20 MB.');
  }
  const send = gallerySender(siteSlug, gallerySlug, { pass, eventId, assets: true });
  const askToken = () =>
    send(`${apiBase}/api/public/upload-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSlug, eventSlug: gallerySlug })
    });
  let tokenRes = await askToken();
  if (tokenRes.status === 404 && eventId) {
    await fetch(`/api/v1/admin/cover-options?eventId=${encodeURIComponent(eventId)}`, { cache: 'no-store' });
    tokenRes = await askToken();
  }
  const tokenJson = await tokenRes.json().catch(() => null);
  const token = tokenJson?.data?.token || tokenJson?.token;
  if (!tokenRes.ok || !token) throw new Error(tokenJson?.error || 'Uploads aren’t open for this gallery yet.');
  const form = new FormData();
  list.forEach((file) => form.append('images[]', file));
  form.append('uploaderName', uploaderName || 'Manchester Gents');
  form.append('source', 'website');
  const res = await fetch(`${apiBase}/api/sites/${encodeURIComponent(siteSlug)}/events/${encodeURIComponent(gallerySlug)}/photos/bulk-upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) throw new Error(json?.error || 'The upload didn’t work. Try again.');
  for (const key of cache.keys()) if (key.startsWith(`${siteSlug}/${gallerySlug}/`)) cache.delete(key);
  return list.length;
}
