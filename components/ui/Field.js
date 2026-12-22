import { useId } from 'react';
import styles from './Field.module.css';

// A labelled form field: label, optional hint, then the control.
// as        'input' (default), 'textarea' or 'select'
// label     the field's name, in sentence case ("Special requests (optional)")
// hint      a quieter line under the label
// error     a message under the control (sets aria-invalid)
// children  options for a select
// prefix    a quiet mark inside the box before the text ('@'), optional
// after     something inside the box at the right end (a Show button), optional
// Any other props go to the control (value, onChange, rows, type, required…).
export default function Field({ as: Control = 'input', label, hint, error, id, className, children, prefix = null, after = null, ...rest }) {
  const autoId = useId();
  const fieldId = id || autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const control = (
    <Control
      id={fieldId}
      className={styles.control}
      aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      aria-invalid={error ? true : undefined}
      {...rest}
    >
      {children}
    </Control>
  );
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      {label ? (
        <label htmlFor={fieldId} className={styles.label}>
          {label}
        </label>
      ) : null}
      {hint ? (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
      {prefix || after ? (
        <div className={[styles.wrap, prefix ? styles.hasPrefix : null, after ? styles.hasAfter : null].filter(Boolean).join(' ')}>
          {prefix ? (
            <span className={styles.prefix} aria-hidden="true">
              {prefix}
            </span>
          ) : null}
          {control}
          {after ? <span className={styles.after}>{after}</span> : null}
        </div>
      ) : (
        control
      )}
      {error ? (
        <span id={errorId} className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
