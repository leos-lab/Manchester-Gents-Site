import Link from 'next/link';
import styles from './ActionList.module.css';

// Things to do, each a sentence with the one action it needs.
//   items [{ key?, text, action, href }]
export default function ActionList({ items = [], label, className }) {
  if (!items.length) return null;
  return (
    <ul className={[styles.list, className].filter(Boolean).join(' ')} aria-label={label}>
      {items.map((item) => (
        <li key={item.key || item.text} className={styles.item}>
          <span>{item.text}</span>
          {item.href ? (
            <Link href={item.href} className={styles.action}>
              {item.action}
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
