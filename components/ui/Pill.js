import styles from './Pill.module.css';

// A small rounded label for a state ("First night", "Featured").
//   tone 'gold' (default), 'plain' or 'solid' (over a photo)
export default function Pill({ tone = 'gold', className, children }) {
  return <span className={[styles.pill, tone !== 'gold' ? styles[tone] : null, className].filter(Boolean).join(' ')}>{children}</span>;
}
