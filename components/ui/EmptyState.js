import styles from './EmptyState.module.css';

// What to say when a list is empty, and the next thing to do.
//   children  the sentence
//   action    optional node under it (a NightButton, a link)
export default function EmptyState({ children, action = null, className }) {
  return (
    <div className={[styles.empty, className].filter(Boolean).join(' ')}>
      <p className={styles.text}>{children}</p>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
