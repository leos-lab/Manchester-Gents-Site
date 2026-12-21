// Links in messages, and the address of a link preview's picture.
import { createHash } from 'node:crypto';

// The app's rule (splitLinks in mobile/src/components/MessageBubble.js): web
// addresses with a scheme, starting www., or a bare domain on one of these
// endings; trailing punctuation isn't part of the link, and an email address
// isn't a link. Keep the two in step.
const LINK = /\b((?:https?:\/\/|www\.)[^\s<>]+|[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|co\.uk|uk|org|net|io|app|me|info|london)(?:\/[^\s<>]*)?)/gi;
const TRAILING = /[.,!?;:)\]'"’”]+$/;

// The first link in a message, with https:// added when it has no scheme, or null.
export function firstLink(body) {
  if (typeof body !== 'string' || !body) return null;
  for (const match of body.matchAll(LINK)) {
    if (body[match.index - 1] === '@') continue;
    let link = match[0];
    const trailing = link.match(TRAILING)?.[0] || '';
    if (trailing) link = link.slice(0, -trailing.length);
    return /^https?:\/\//i.test(link) ? link : `https://${link}`;
  }
  return null;
}

// The website's version of a preview picture (imageVersion in
// lib/linkPreview.js): the first 12 hex characters of the SHA-256 of the
// picture's source URL, so a new picture isn't hidden behind the old one's
// cache. Null without a picture.
export function imageVersion(imageUrl) {
  if (!imageUrl) return null;
  return createHash('sha256').update(String(imageUrl)).digest('hex').slice(0, 12);
}

// Where clients load a preview's picture (served by the website), or null.
export function previewImagePath(previewId, imageUrl) {
  return imageUrl ? `/api/v1/link-preview/${encodeURIComponent(previewId)}/image?v=${imageVersion(imageUrl)}` : null;
}
