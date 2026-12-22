// Server-only: gallery passes. Galleries are for members, so our server signs a
// pass for each person it lets see one, and Pinstripe checks it. The key is
// derived from PINSTRIPE_MANAGEMENT_TOKEN, which never leaves the server.
// Never put a pass in an address or a log.
// Keep in step with Pinstripe-API src/lib/galleryPass.js: both test files hold
// the same example pass.
import crypto from 'node:crypto';
import { PINSTRIPE_SITE_SLUG } from './pinstripe';

const KEY_CONTEXT = 'gallery-pass-v1';
const HOUR = 60 * 60 * 1000;
const HOURS = 12;

export function signGalleryPass({ site, event, upload, exp }, managementToken) {
  const key = crypto.createHmac('sha256', managementToken).update(KEY_CONTEXT).digest();
  const payload = Buffer.from(JSON.stringify({ v: 1, site, event, upload, exp })).toString('base64url');
  return `${payload}.${crypto.createHmac('sha256', key).update(payload).digest('base64url')}`;
}

// A pass for one of this site's galleries. Call it only for someone who may see
// that gallery; `upload: true` only for someone who may add photos to it. Null
// without a management token (a developer's copy): Pinstripe then decides.
// It runs out on the hour, 12 to 13 hours from now, so everything made in the
// same hour is the same and Next's fetch cache still works.
export function galleryPass(eventSlug, { upload = false, now = Date.now() } = {}) {
  const token = process.env.PINSTRIPE_MANAGEMENT_TOKEN || process.env.API_TOKEN;
  if (!token || !eventSlug) return null;
  const exp = (Math.floor(now / HOUR) + HOURS + 1) * HOUR;
  return signGalleryPass({ site: PINSTRIPE_SITE_SLUG, event: eventSlug, upload: Boolean(upload), exp }, token);
}
