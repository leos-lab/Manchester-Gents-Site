import styles from './Meter.module.css';

// How full something is (a night's places), as a thin gold bar. Say the
// numbers in words next to it; the bar only shows the shape.
//   value, max, size 'normal' | 'small', label (accessible text)
export default function Meter({ value = 0, max = 1, size = 'normal', label, className, style }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      className={[styles.meter, size === 'small' ? styles.small : null, className].filter(Boolean).join(' ')}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}
