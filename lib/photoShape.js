// The shape (width / height) of a gallery photo, and where each photo goes in
// the gallery's staggered columns. Pure, so it's unit tested
// (test/photoShape.test.mjs).
//
// The photo service lists some phone photos on their side: 4032×3024 for one
// that shows as 3024×4032 (it lists the size before the camera's rotation is
// applied). So the listed size is only a first guess; once a photo's picture
// has loaded, its own size is used.
const FALLBACK = 0.8;
// Grid rows per column-width of height.
export const ROW_UNITS = 100;

const ratioOf = (width, height) => (width > 0 && height > 0 ? width / height : null);

//   photo   { id, width, height } as listed
//   shapes  Map of photo id -> the loaded picture's own ratio
export function photoRatio(photo, shapes) {
  return shapes?.get(photo.id) || ratioOf(photo.width, photo.height) || FALLBACK;
}

// The loaded picture's ratio when the listed one is wrong, or null when
// they agree (a small thumbnail's rounding aside), so tiles only move for
// photos that need it.
export function correctedRatio(photo, naturalWidth, naturalHeight) {
  const actual = ratioOf(naturalWidth, naturalHeight);
  if (!actual) return null;
  const listed = ratioOf(photo.width, photo.height) || FALLBACK;
  return Math.abs(actual / listed - 1) > 0.02 ? actual : null;
}

// Staggered columns: each photo goes in the shortest column so far, so
// learning a photo's real shape only moves the photos after it (which are
// mostly further down, and not on screen yet). Returns a Map of photo id ->
// { column, row, span } for CSS grid.
export function placePhotos(photos, columnCount, shapes) {
  const heights = new Array(columnCount).fill(0);
  const places = new Map();
  for (const photo of photos) {
    const column = heights.indexOf(Math.min(...heights));
    const span = Math.max(20, Math.round(ROW_UNITS / photoRatio(photo, shapes)));
    places.set(photo.id, { column: column + 1, row: heights[column] + 1, span });
    heights[column] += span;
  }
  return places;
}
