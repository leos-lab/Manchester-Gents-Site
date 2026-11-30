import Link from 'next/link';
import styles from './TextLink.module.css';

// A text link. With href it's a link (a plain one, in a new tab, for other
// sites; mailto: and tel: stay plain links), otherwise a button that looks
// like one.
//   tone  'inline' (gold, inside or after a sentence, underlined on hover,
//         the sentence's size), 'gold' (underlined, the main thing after a
//         sentence), 'quiet' (default: a second action, cream underlined),
//         'mute' (a quieter aside, underlined on hover) or 'danger'
export default function TextLink({ href, tone = 'quiet', className, children, type = 'button', ...rest }) {
  const classes = [styles[tone] || styles.quiet, className].filter(Boolean).join(' ');
  if (href) {
    if (/^(https?:|mailto:|tel:)/.test(href)) {
      const external = /^https?:/.test(href);
      return (
        <a href={href} className={classes} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} {...rest}>
          {children}
        </a>
      );
    }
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
