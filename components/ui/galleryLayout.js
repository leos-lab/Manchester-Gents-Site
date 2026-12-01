// How many photos a GalleryGrid shows, and which are the big (2×2) ones, so
// every row is full at both widths (`columns` across on a wide screen, three
// on a phone). Pure, so it's unit tested (test/galleryLayout.test.mjs).

// Places tiles the way CSS grid's dense auto-flow does and reports whether
// they fill whole rows without a gap.
export function fillsRows(sizes, columns) {
  const rows = [];
  const free = (r, c) => !(rows[r] && rows[r][c]);
  const take = (r, c) => {
    rows[r] = rows[r] || [];
    rows[r][c] = true;
  };
  for (const span of sizes) {
    if (span > columns) return false;
    let placed = false;
    for (let r = 0; !placed; r += 1) {
      for (let c = 0; c + span <= columns && !placed; c += 1) {
        let fits = true;
        for (let dr = 0; dr < span && fits; dr += 1) for (let dc = 0; dc < span && fits; dc += 1) fits = free(r + dr, c + dc);
        if (fits) {
          for (let dr = 0; dr < span; dr += 1) for (let dc = 0; dc < span; dc += 1) take(r + dr, c + dc);
          placed = true;
        }
      }
    }
  }
  for (let r = 0; r < rows.length; r += 1) for (let c = 0; c < columns; c += 1) if (free(r, c)) return false;
  return true;
}

// { count, big: Set of indexes, columns?, phoneColumns? }: the most photos
// (up to `available`) that fill whole rows at both widths, with one or two
// big tiles where possible. Fewer than six photos make one row of that many
// (`columns` and `phoneColumns` then say how many across).
export function galleryLayout(available, columns = 6, phoneColumns = 3) {
  const max = Math.max(0, Math.floor(available || 0));
  if (max < 6) return { count: max, big: new Set(), columns: max, phoneColumns: max };
  for (let count = max; count > 0; count -= 1) {
    const options = [[0, 5], [0, 4], [0, 3], [0], []];
    for (const big of options) {
      if (big.some((i) => i >= count)) continue;
      const sizes = Array.from({ length: count }, (_, i) => (big.includes(i) ? 2 : 1));
      if (fillsRows(sizes, columns) && fillsRows(sizes, phoneColumns)) return { count, big: new Set(big) };
    }
  }
  return { count: 0, big: new Set() };
}
