import styles from './SearchField.module.css';

// A pill search box that submits as a GET form (Enter to search: a form with
// one text field submits on Enter, so there's no hidden Search button to Tab to).
//   action       where the form goes ('/members')
//   name         the query parameter (default 'q')
//   label        accessible label ("Search members")
//   placeholder  e.g. "Search by name"
//   hidden       other parameters to keep, { show: 'met' } (empty values skipped)
// Any other props go on the <input> (onChange, value, … for a client-side filter;
// pass `action={null}` to render the input without a form).
export default function SearchField({ action, name = 'q', id, label, placeholder, defaultValue, hidden = {}, className, ...inputProps }) {
  const inputId = id || `search-${name}`;
  const field = (
    <>
      <label htmlFor={inputId} className={styles.srOnly}>
        {label}
      </label>
      <input id={inputId} name={name} type="search" className={styles.input} defaultValue={defaultValue} placeholder={placeholder} autoComplete="off" {...inputProps} />
    </>
  );
  if (action === null) return <div className={[styles.search, className].filter(Boolean).join(' ')}>{field}</div>;
  return (
    <form className={[styles.search, className].filter(Boolean).join(' ')} role="search" action={action}>
      {field}
      {Object.entries(hidden)
        .filter(([, value]) => value)
        .map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
    </form>
  );
}
