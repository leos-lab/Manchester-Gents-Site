import styles from './Timeline.module.css';

// How the evening goes: a gold line with a time and what happens.
// items [{ time: '7pm', text: 'Doors open in the back room' }] (text can be a node)
export default function Timeline({ items = [], label, className }) {
  if (!items.length) return null;
  return (
    <ul className={[styles.tl, className].filter(Boolean).join(' ')} aria-label={label}>
      {items.map((item, i) => (
        <li key={item.id ?? `${item.time}-${i}`} className={styles.item}>
          {item.time ? <b className={styles.time}>{item.time}</b> : null}
          {item.text}
        </li>
      ))}
    </ul>
  );
}
