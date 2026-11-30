import Link from 'next/link';
import { nightButtonClass } from '@/components/night';

// A pill button that is a link (components/night's button styles): Next's
// Link for pages on the site; a plain link for other sites (opens in a new
// tab), mailto: and data: links (a calendar file, with `download`).
// variant 'gold' | 'ghost' | 'line'; size 'sm'; block for full width.
export default function LinkButton({ href, variant = 'gold', size, block, download, className, children, ...rest }) {
  const classes = nightButtonClass({ variant, size, block, className });
  if (/^(https?:|data:|mailto:|tel:)/.test(href || '')) {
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
