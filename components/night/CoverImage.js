import { preload } from 'react-dom';
import bokeh from './bokeh.module.css';
import styles from './CoverImage.module.css';

import { placeholderVariant } from './placeholder';

export { placeholderVariant };

const position = (point) => (point ? `${point.x}% ${point.y}%` : undefined);

// A night's picture filling its (positioned) parent: the cover photo, toned
// navy and gold, cropped around its focus point (a separate one for tall,
// phone-width crops), or the night-time placeholder when there is none.
// `cover` is what lib/covers.js returns.
// crop: 'auto' (wide focus, tall focus on a portrait screen), 'wide' (strips,
// thumbnails) or 'tall' (3:4 shelf covers).
// sizes: how wide it shows (for srcSet), so a thumbnail doesn't load the
// full-width image. Defaults to the whole screen.
// variant: a placeholder chosen by the caller (placeholderVariants() for a row
// of tiles); otherwise it comes from the seed.
export default function CoverImage({ cover, seed, variant, alt = '', priority = false, crop = 'auto', sizes = '100vw', className }) {
  if (!cover?.url) {
    return <span className={[styles.fill, bokeh[variant || placeholderVariant(seed)], className].filter(Boolean).join(' ')} aria-hidden="true" />;
  }
  // The first thing on the page: start fetching it with the HTML, not after
  // the CSS and scripts (a <link rel="preload"> in the head).
  if (priority) {
    preload(cover.url, { as: 'image', fetchPriority: 'high', ...(cover.srcSet ? { imageSrcSet: cover.srcSet, imageSizes: sizes } : {}) });
  }
  const style = {
    '--cover-focus': position(cover.focus) || '50% 50%',
    '--cover-focus-tall': position(cover.mobileFocus) || position(cover.focus) || '50% 50%'
  };
  // The night-time placeholder sits behind the photo, so a cover that's still
  // loading (or slow to decode) shows the lights, not a blank navy frame.
  return (
    <span className={[styles.fill, bokeh[variant || placeholderVariant(seed)], styles.photo, crop === 'tall' ? styles.tall : crop === 'auto' ? styles.auto : null, className].filter(Boolean).join(' ')} style={style}>
      {/* Pinstripe serves sized images; Workers has no image optimiser. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover.url}
        srcSet={cover.srcSet || undefined}
        sizes={cover.srcSet ? sizes : undefined}
        alt={alt}
        className={styles.img}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
      />
    </span>
  );
}
