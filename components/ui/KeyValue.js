import styles from './KeyValue.module.css';

// Facts read as a list: what it is, the value, and an action on the right
// ("Change", "Replace"). A row can open in place: pass `open` with what to
// show instead of the value (a one-field form).
//   rows  [{ key, label, value, note?, action?, open? }]
//         value: string or node (empty shows `empty`); note: a quieter line under it
//   empty what an empty value says ("Not added")
export default function KeyValue({ rows = [], empty = 'Not added', label, className }) {
  return (
    <dl className={[styles.list, className].filter(Boolean).join(' ')} aria-label={label}>
      {rows.filter(Boolean).map((row) => (
        <div key={row.key || row.label} className={[styles.row, row.open ? styles.open : null].filter(Boolean).join(' ')}>
          <dt className={styles.label}>{row.label}</dt>
          <dd className={styles.value}>
            {row.open ? (
              row.open
            ) : (
              <>
                {row.value || row.value === 0 ? row.value : <span className={styles.empty}>{empty}</span>}
                {row.note ? <span className={styles.note}>{row.note}</span> : null}
              </>
            )}
          </dd>
          {!row.open && row.action ? <dd className={styles.action}>{row.action}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
