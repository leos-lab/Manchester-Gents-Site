// Sizes worked out from the space there is. Plain functions with no React or
// native imports, so test/fit.test.mjs can run them in Node.

// The side insets a sheet's content needs on iOS, from the window's own. A
// sheet floats over the window, the iPhone Duo's side rail included, so the
// rail's inset would only leave an empty strip down one side of it. In a
// short window (a phone held sideways) a sheet fills the screen, and the
// camera's inset still counts.
export const SHORT_WINDOW = 500;
export function sheetSides({ height, left = 0, right = 0 }) {
  return height < SHORT_WINDOW ? { left, right } : { left: 0, right: 0 };
}

// An icon on Android is a letter of a symbol font, so it grows with the
// phone's text size while its box doesn't, and only a corner of it shows.
// The size to ask for so it's drawn at `size` whatever the text size.
export function symbolSize(size, fontScale) {
  return fontScale > 0 ? size / fontScale : size;
}

// Where a full-width cover's words start: in line with the centred column
// under it (`column` wide with its own padding), or `pad` in from the edge
// when there's no room to spare.
export function coverStart({ width, left = 0, pad, column, columnPad }) {
  return left + Math.max(pad, Math.floor((width - column) / 2) + columnPad);
}

// The width of each of two equal columns with `gap` between them.
export function halfColumn({ width, padding, gap }) {
  return Math.max(0, Math.floor((width - 2 * padding - gap) / 2));
}
