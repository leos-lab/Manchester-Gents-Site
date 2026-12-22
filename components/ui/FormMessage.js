import styles from './FormMessage.module.css';

// The line after a form does something: a confirmation (read out politely)
// or an error (read out at once). Renders nothing without children.
//   tone 'ok' (default) or 'error'
export default function FormMessage({ tone = 'ok', className, children }) {
  if (!children) return null;
  const error = tone === 'error';
  return (
    <p className={[styles.message, error ? styles.error : null, className].filter(Boolean).join(' ')} role={error ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
