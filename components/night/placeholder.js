// Which night-time placeholder (bokeh.module.css .c1 to .c8) a night gets.
export const PLACEHOLDER_VARIANTS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];

// The same night always gets the same placeholder.
export function placeholderVariant(seed) {
  const text = String(seed ?? '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return PLACEHOLDER_VARIANTS[hash % PLACEHOLDER_VARIANTS.length];
}

// For a row of tiles (a shelf of past nights): each night's own placeholder,
// stepped on when it would repeat one of the `spread` tiles before it, so no
// two neighbours (or tiles in a row of four) look the same. Stays the same
// for the same list.
export function placeholderVariants(seeds, spread = 3) {
  const out = [];
  for (const seed of seeds) {
    let index = PLACEHOLDER_VARIANTS.indexOf(placeholderVariant(seed));
    const recent = out.slice(-spread);
    for (let tries = 0; tries < PLACEHOLDER_VARIANTS.length && recent.includes(PLACEHOLDER_VARIANTS[index]); tries += 1) {
      index = (index + 1) % PLACEHOLDER_VARIANTS.length;
    }
    out.push(PLACEHOLDER_VARIANTS[index]);
  }
  return out;
}
