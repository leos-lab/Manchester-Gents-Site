// A night's share card: the picture a link to the night (or its photos) shows
// in WhatsApp, iMessage and the like. Drawn by app/events/[slug]/opengraph-image.js:
//   the club's logo
//   the night's name
//   one line about it
//   date | place
// An admin can write their own words for any of the three (the Sharing tab;
// Event.photosOg*, from when only the photos link had this card).
// Behind them: the night's own cover, or with none a plain colour an admin
// chose (Event.backgroundColor), or the club's navy. Never another night's photo.
import { nightDateLabel } from './tonight.js';

export const SHARE_CARD_SIZE = { width: 1200, height: 630 };
export const DEFAULT_NIGHT_LINE = 'A quarterly suited social in Manchester';

// mobile/app/(tabs)/admin/share-card.js shows the same defaults.
export function shareCardText(event) {
  const date = nightDateLabel(event, { year: true, time: false });
  return {
    title: event?.photosOgTitle || event?.title || 'Manchester Gents',
    subtitle: event?.photosOgSubtitle || event?.subtitle || DEFAULT_NIGHT_LINE,
    detail: event?.photosOgDetail || [date, event?.location || 'Manchester'].filter(Boolean).join(' | ')
  };
}

// A colour as the admin's colour box sends it.
export const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
// The club's navy, for the colour box before one is chosen.
export const STANDARD_COLOUR = '#102033';
const CREAM = '#f7f4ed';
const NAVY = '#0b1523';
const GOLD = '#ffd460';

// WCAG contrast between two #rrggbb colours, 1 to 21.
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, blue] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// A plain card's colours: cream words or navy, whichever reads better, and the
// logo in gold where gold shows up. Null for no colour (the club's navy).
export function shareCardColours(colour) {
  if (!HEX_COLOUR.test(colour || '')) return null;
  const text = contrast(CREAM, colour) >= contrast(NAVY, colour) ? CREAM : NAVY;
  return { background: colour, text, logo: contrast(GOLD, colour) >= 3 ? GOLD : text };
}

// For a page's openGraph and twitter `images`.
export function shareCardImage(slug, alt) {
  return { url: `/events/${slug}/opengraph-image`, ...SHARE_CARD_SIZE, alt };
}
