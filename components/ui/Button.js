import Link from 'next/link';
import styles from './Button.module.css';

// The site's one pill button (documentation/mockups/tonight-and-cover.html).
//   variant  'gold' (the one thing to do), 'ghost' (the second thing, on a
//            cover), 'line' (on plain navy), 'danger' (soft coral, only for
//            things that delete or ban), or 'red' and 'redLine' (the app's red,
//            filled and outlined: saying you're under 18)
//   size     'sm' (settings rows) or 'xs' (table rows); block for full width
//   href     makes it a link: Next's Link for pages on the site; a plain link
//            for other sites (opens in a new tab), mailto:, tel: and data:
//            links (a calendar file, with `download`)
// buttonClass() gives the same class names for places that render their own
// element (a form's submit button, a label wrapping a file input).
export function buttonClass({ variant = 'gold', size, block = false, className } = {}) {
  return [styles.btn, styles[variant] || styles.gold, size === 'sm' || size === 'xs' ? styles[size] : null, block ? styles.block : null, className]
    .filter(Boolean)
    .join(' ');
}

const PLAIN_LINK = /^(https?:|data:|mailto:|tel:|blob:|#)/;

export default function Button({ href, variant = 'gold', size, block, download, className, children, type = 'button', ...rest }) {
  const classes = buttonClass({ variant, size, block, className });
  if (href) {
    if (PLAIN_LINK.test(href)) {
      const external = /^https?:/.test(href);
      return (
        <a
          href={href}
          className={classes}
          download={download || undefined}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          {...rest}
        >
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
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}

// A row of buttons under a sentence.
export function ButtonRow({ children, align, className }) {
  return <div className={[styles.row, align === 'end' ? styles.end : null, className].filter(Boolean).join(' ')}>{children}</div>;
}
