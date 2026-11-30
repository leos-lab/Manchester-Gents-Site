import styles from './NumberedSteps.module.css';

// Steps that really are a sequence, each with its number in a gold ring.
//   children  <li> items; put the lead words of each in <b>
export default function NumberedSteps({ label, className, children }) {
  return (
    <ol className={[styles.steps, className].filter(Boolean).join(' ')} aria-label={label}>
      {children}
    </ol>
  );
}
