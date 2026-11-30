import Link from 'next/link';
import styles from './Tabs.module.css';

// Page tabs as links (each tab is its own URL), the current one underlined gold.
//   items [{ key, label, href }], current, label (accessible name)
export default function Tabs({ items = [], current, label, className }) {
  return (
    <nav className={[styles.tabs, className].filter(Boolean).join(' ')} aria-label={label}>
      {items.map((item) => (
        <Link key={item.key} href={item.href} className={styles.tab} aria-current={item.key === current ? 'page' : undefined} scroll={false}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
