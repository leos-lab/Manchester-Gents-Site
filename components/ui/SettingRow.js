import styles from './SettingRow.module.css';

// One setting or one thing to do, as a sentence: a bold line, a quieter line
// under it, and the control (a Switch, a button, a link) on the right.
//   title, children (the quieter line), control
//   sub       indented under the row above
//   stack     on a phone, put the control under the words (for buttons)
export default function SettingRow({ title, children, control, sub = false, stack = false, id, className }) {
  return (
    <div id={id} className={[styles.row, sub ? styles.sub : null, stack ? styles.stackOnPhone : null, className].filter(Boolean).join(' ')}>
      <div className={styles.words}>
        {title ? <b className={styles.title}>{title}</b> : null}
        {children ? <span className={title ? styles.text : undefined}>{children}</span> : null}
      </div>
      {control ? <div className={styles.control}>{control}</div> : null}
    </div>
  );
}
