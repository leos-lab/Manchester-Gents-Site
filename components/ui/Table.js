import styles from './Table.module.css';

// A plain data table: column headings in sentence case, rows with a top rule.
//   columns  [{ key?, label, width? }] (label '' for an actions column)
//   stack    on a phone, each row becomes a block (cells show data-label)
//   fixed    table-layout: fixed (use with widths)
//   children the <tr> rows. In rows:
//     <td data-align="end"> for actions on the right
//     <td data-label="Joined"> names the cell on a phone
//     <tr data-group> a group heading row (<td colSpan>)
//     <tr data-quiet> a quieter row ("and 29 more")
export default function Table({ columns, stack = true, fixed = false, label, className, children }) {
  return (
    <div className={styles.wrap}>
      <table className={[styles.table, stack ? styles.stack : null, fixed ? styles.fixed : null, className].filter(Boolean).join(' ')} aria-label={label}>
        {columns?.some((c) => c.width) ? (
          <colgroup>
            {columns.map((c, i) => (
              <col key={c.key || i} style={c.width ? { width: c.width } : undefined} />
            ))}
          </colgroup>
        ) : null}
        {columns ? (
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c.key || i} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
