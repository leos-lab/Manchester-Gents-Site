import Link from 'next/link';
import styles from './TextLink.module.css';

// An underlined text link: 'gold' (the main thing, after a sentence), 'quiet'
// (a second action) or 'danger'. With href it's a link, otherwise a button.
export default function TextLink({ href, tone = 'quiet', className, children, type = 'button', ...rest }) {
  const classes = [styles[tone] || styles.quiet, className].filter(Boolean).join(' ');
  if (href) {
    return (
      <Link href={href} className={classes} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} className={`${classes} ${styles.button}`} {...rest}>
      {children}
    </button>
  );
}
