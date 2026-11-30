import Link from 'next/link';
import styles from './GalleryGrid.module.css';

// Photos as a tight grid: six across on a wide screen (three on a phone),
// with the first and sixth photo twice the size.
// photos  [{ id, src, srcSet?, alt? }]
// href    where every photo leads (a gallery), optional
// label   accessible name for the list
export default function GalleryGrid({ photos = [], href, label, className }) {
  if (!photos.length) return null;
  return (
    <ul className={[styles.grid, className].filter(Boolean).join(' ')} aria-label={label}>
      {photos.map((photo, i) => {
        const big = i === 0 || i === 5;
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
