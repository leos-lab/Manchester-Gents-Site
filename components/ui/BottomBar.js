'use client';

import Link from 'next/link';
import styles from './BottomBar.module.css';

// A bar of a few big targets along the bottom of a phone screen (hidden on
// wider screens).
//   items [{ key, label, href, current } | { key, label, onClick, expanded, controls }]
export default function BottomBar({ items = [], label, className }) {
  return (
    <nav className={[styles.bar, className].filter(Boolean).join(' ')} aria-label={label}>
      {items.map((item) =>
        item.href ? (
          <Link key={item.key} href={item.href} className={styles.item} aria-current={item.current ? 'page' : undefined}>
            {item.label}
          </Link>
        ) : (
          <button key={item.key} type="button" className={styles.item} aria-expanded={item.expanded} aria-controls={item.controls} onClick={item.onClick}>
            {item.label}
          </button>
        )
      )}
    </nav>
  );
}
