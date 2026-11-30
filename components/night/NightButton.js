import Link from 'next/link';
import styles from './night.module.css';

// Class names for a button, for places that render their own element
// (a form's submit button in a client component, say).
export function nightButtonClass({ variant = 'gold', size, block = false, className } = {}) {
  return [styles.btn, styles[variant] || styles.gold, size === 'sm' ? styles.sm : null, block ? styles.block : null, className]
    .filter(Boolean)
    .join(' ');
}

// A pill button: 'gold' (the one thing to do), 'ghost' (the second thing, on a
// cover) or 'line' (on plain navy). With href it's a link; otherwise a button.
// size 'sm' for settings rows; block for full width on a phone form.
export default function NightButton({ href, variant = 'gold', size, block, className, children, type = 'button', ...rest }) {
  const classes = nightButtonClass({ variant, size, block, className });
  if (href) {
    const external = /^(https?:|mailto:|tel:)/.test(href);
    return external ? (
      <a href={href} className={classes} {...rest}>
        {children}
      </a>
    ) : (
      <Link href={href} className={classes} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}

// A row of buttons under a sentence.
export function NightActions({ children, className }) {
  return <div className={[styles.actions, className].filter(Boolean).join(' ')}>{children}</div>;
}
