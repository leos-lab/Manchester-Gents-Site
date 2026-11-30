import Link from 'next/link';
import styles from './Facts.module.css';

// Short facts side by side, three across on a wide screen (one column on a
// phone): a bold first line and a quieter one.
// items  [{ key?, title, text, href?, linkText? }]
//        href alone links the title; with linkText a gold link follows the text.
// label  accessible name for the list
export default function Facts({ items = [], label, className }) {
  const list = items.filter((item) => item && (item.title || item.text));
  if (!list.length) return null;
  return (
    <ul className={[styles.facts, className].filter(Boolean).join(' ')} aria-label={label}>
      {list.map((item) => (
        <li key={item.key || item.title || item.text} className={styles.fact}>
          {item.title ? (
            <b className={styles.title}>
              {item.href && !item.linkText ? (
                <Link href={item.href} className={styles.titleLink}>
                  {item.title}
                </Link>
              ) : (
                item.title
              )}
            </b>
          ) : null}
          {item.text ? (
            <span className={styles.text}>
              {item.text}
              {item.href && item.linkText ? (
                <>
                  {' '}
                  <Link href={item.href} className={styles.link}>
                    {item.linkText}
                  </Link>
                </>
              ) : null}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
