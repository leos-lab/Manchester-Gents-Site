// A night's cover focus points, as the website's cover picker sets them
// (components/admin/CoverPicker.js) and PATCH /api/events/:id/cover stores
// them: { x, y } for the wide crop, plus mobile { x, y } for the tall one.
// Plain functions, tested in test/admin.test.mjs.

// The frames covers are cropped to: the home page on a computer (about
// 1440 × 640) and on a phone (about 390 × 700).
export const WIDE = 1440 / 640;
export const TALL = 390 / 700;
export const CENTRE = { x: 50, y: 50 };

export const clampPercent = (n) => Math.round(Math.min(100, Math.max(0, n)));

const point = (p) => (p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : null);

// Event.coverFocus (or null) -> { focus, mobile }.
export function parseCoverFocus(raw) {
  return { focus: point(raw) || CENTRE, mobile: point(raw?.mobile) };
}

// What the cover PATCH takes: { coverImageUrl, coverFocus }.
export function coverPayload(cover) {
  if (!cover?.url) return { coverImageUrl: null, coverFocus: null };
  const focus = point(cover.focus) || CENTRE;
  return { coverImageUrl: cover.url, coverFocus: { ...focus, mobile: point(cover.mobile) } };
}

// The visible part of a photo (aspect `ratio`, width / height) in a frame of
// aspect `frame`, cropped around `focus`, as percentages of the photo.
export function cropBox(ratio, frame, focus) {
  const fw = Math.min(1, frame / ratio);
  const fh = Math.min(1, ratio / frame);
  const p = focus || CENTRE;
  return { left: (1 - fw) * p.x, top: (1 - fh) * p.y, width: fw * 100, height: fh * 100 };
}

// A tap at (x, y) in a box of width × height, as a focus point.
export function tapToPoint(x, y, width, height) {
  if (!width || !height) return CENTRE;
  return { x: clampPercent((x / width) * 100), y: clampPercent((y / height) * 100) };
}

// The three places a cover can come from, in the website's order.
export const SOURCES = [
  { key: 'night', label: 'This night' },
  { key: 'venue', label: 'At this venue' },
  { key: 'promo', label: 'Promo photos' }
];

// The first source with photos, else Promo (where uploads go).
export function firstSource(photos) {
  if (photos?.night?.length) return 'night';
  if (photos?.venue?.length) return 'venue';
  return 'promo';
}

// When a source has nothing, say why (as the website does).
export function emptySourceText(source, { saved = true, location = '' } = {}) {
  if (source === 'night') {
    return saved ? 'No photos from this night yet. After the night, choose one of its own photos here.' : 'Save the night first; its own photos arrive after the night.';
  }
  if (source === 'venue') {
    return location ? 'No earlier nights at this venue have photos.' : 'Add the venue to see photos from earlier nights there.';
  }
  return 'No promo photos yet. Upload one above, or add them from Sharing.';
}
