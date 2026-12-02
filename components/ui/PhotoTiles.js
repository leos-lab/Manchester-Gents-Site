'use client';

import styles from './PhotoTiles.module.css';

// A grid of photos to choose from: tap one to select it. Each tile can be
// marked (gold edge, e.g. featured), dimmed (e.g. hidden) and carry a badge.
//   photos      [{ id, thumb|src, label?, badge?, marked?, dim? }]
//   selectedId  the selected photo's id; onSelect(photo)
//   columns     across on a wide screen (6), phoneColumns (3), ratio ('1' or '16/10')
export default function PhotoTiles({ photos = [], selectedId, onSelect, columns = 6, phoneColumns = 3, ratio = '1', label, className }) {
  return (
    <ul
      className={[styles.grid, className].filter(Boolean).join(' ')}
      style={{ '--tiles': columns, '--tiles-phone': phoneColumns, '--tile-ratio': ratio }}
      aria-label={label}
    >
      {photos.map((photo) => {
        const selected = photo.id === selectedId;
        return (
          <li key={photo.id}>
            <button
              type="button"
              className={[styles.tile, photo.marked ? styles.marked : null, photo.dim ? styles.dim : null, selected ? styles.selected : null].filter(Boolean).join(' ')}
              aria-pressed={selected}
              aria-label={photo.label || 'Photo'}
              onClick={() => onSelect?.(photo)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.thumb || photo.src} alt="" loading="lazy" decoding="async" />
              {photo.badge ? (
                <span className={styles.badge} title={photo.badge}>
                  {photo.badge}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
