// Sizes worked out from the space there is. Plain functions with no React or
// native imports, so test/fit.test.mjs can run them in Node.

// The side insets a sheet's content needs on iOS, from the window's own. On
// the open iPhone Duo a sheet is a card well inside the window (about 653pt
// wide in 951pt), clear of the side rail, so the rail's inset would only leave
// an empty strip in it. Anywhere narrower (the closed Duo) or shorter (a phone
// held sideways) the sheet reaches the window's edges, where the camera, clock
// and wifi are drawn over it, and the insets count.
const SHEET_WIDTH = 660;
const SHORT_WINDOW = 500;
export function sheetSides({ width, height, left = 0, right = 0 }) {
  const beside = (width - SHEET_WIDTH) / 2;
  const clear = height >= SHORT_WINDOW && beside >= Math.max(left, right);
  return clear ? { left: 0, right: 0 } : { left, right };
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
