import styles from './EmptyState.module.css';

// What to say when a list is empty, and the next thing to do.
//   children  the sentence
//   action    optional node under it (a Button, a link)
//   compact   smaller type, for a narrow list (the chat sidebar)
export default function EmptyState({ children, action = null, compact = false, className }) {
  return (
    <div className={[styles.empty, compact ? styles.compact : null, className].filter(Boolean).join(' ')}>
      <p className={styles.text}>{children}</p>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
