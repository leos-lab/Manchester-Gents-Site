import Link from 'next/link';
import styles from './Chips.module.css';

// A row of filter chips as links; the current one is gold.
//   items    [{ key, label, href, count? }], or { key, label, onClick, count? }
//            for a chip that changes something on the page (a button with
//            aria-pressed). count shows after the label, quieter ("Featured 5"),
//            the same way SectionHeading shows one.
//   current  the key of the chip that's on
//   label    accessible name for the row ("Show")
const count = (item) => (item.count === undefined || item.count === null ? null : <span className={styles.count}>{item.count}</span>);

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
              {count(item)}
            </button>
          );
        }
        return (
          <Link key={item.key} href={item.href} className={on ? `${styles.chip} ${styles.on}` : styles.chip} aria-current={on ? 'page' : undefined}>
            {item.label}
            {count(item)}
          </Link>
        );
      })}
    </Tag>
  );
}
