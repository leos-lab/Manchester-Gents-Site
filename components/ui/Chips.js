import Link from 'next/link';
import styles from './Chips.module.css';

// A row of filter chips as links; the current one is gold.
//   items    [{ key, label, href }], or { key, label, onClick } for a chip
//            that changes something on the page (a button with aria-pressed)
//   current  the key of the chip that's on
//   label    accessible name for the row ("Show")
export default function Chips({ items = [], current, label, className }) {
  if (!items.length) return null;
  const Tag = items.some((item) => item.href) ? 'nav' : 'div';
  return (
    <Tag className={[styles.chips, className].filter(Boolean).join(' ')} aria-label={label} role={Tag === 'div' ? 'group' : undefined}>
      {items.map((item) => {
        const on = item.key === current;
        if (!item.href) {
          return (
            <button key={item.key} type="button" className={on ? `${styles.chip} ${styles.on} ${styles.button}` : `${styles.chip} ${styles.button}`} aria-pressed={on} onClick={item.onClick}>
              {item.label}
            </button>
          );
        }
        return (
          <Link key={item.key} href={item.href} className={on ? `${styles.chip} ${styles.on}` : styles.chip} aria-current={on ? 'page' : undefined}>
            {item.label}
          </Link>
        );
      })}
    </Tag>
  );
}
