import Link from 'next/link';
import { galleryLayout } from './galleryLayout';
import styles from './GalleryGrid.module.css';

// Photos as a tight grid: six (or four) across on a wide screen and three on
// a phone, with one or two photos twice the size. It shows as many of the
// photos as fill whole rows at both widths (components/ui/galleryLayout.js),
// so there are never holes.
// photos   [{ id, src, srcSet?, alt? }]
// columns  6 (default, a full-width section) or 4 (a narrower column)
// href     where every photo leads (a gallery), optional
// label    accessible name for the list
export default function GalleryGrid({ photos = [], columns = 6, href, label, className }) {
  const cols = columns === 4 ? 4 : 6;
  const layout = galleryLayout(photos.length, cols);
  if (!layout.count) return null;
  const style = { '--grid-cols': layout.columns || cols, '--grid-cols-phone': layout.phoneColumns || 3 };
  return (
    <ul className={[styles.grid, className].filter(Boolean).join(' ')} style={style} aria-label={label}>
      {photos.slice(0, layout.count).map((photo, i) => {
        const big = layout.big.has(i);
        const img = (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.src}
            srcSet={photo.srcSet || undefined}
            sizes={big ? '(min-width: 900px) 33vw, 66vw' : '(min-width: 900px) 17vw, 33vw'}
            alt={photo.alt || ''}
            loading="lazy"
            decoding="async"
          />
        );
        return (
          <li key={photo.id ?? i} className={big ? styles.big : undefined}>
            {href ? (
              <Link href={href} className={styles.tile} aria-label={label ? `${label}: open the gallery` : 'Open the gallery'}>
                {img}
              </Link>
            ) : (
              <span className={styles.tile}>{img}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
