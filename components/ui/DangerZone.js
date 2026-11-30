import styles from './DangerZone.module.css';

// The one dangerous action on a page, set apart in soft coral.
//   title, children (what it does), action (a danger Button)
export default function DangerZone({ title, children, action, className }) {
  return (
    <div className={[styles.zone, className].filter(Boolean).join(' ')}>
      <div>
        <b className={styles.title}>{title}</b>
        {children ? <span className={styles.text}>{children}</span> : null}
      </div>
      {action}
    </div>
  );
}
