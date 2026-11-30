import Link from 'next/link';
import { nightButtonClass } from '@/components/night';
import styles from './Button.module.css';

// The site's pill buttons (components/night), plus a 'danger' look (soft
// coral, only for things that delete or ban) and an 'xs' size for table rows.
//   variant  'gold' | 'ghost' | 'line' | 'danger'
//   size     'sm' | 'xs'
//   href     makes it a link
export function buttonClass({ variant = 'gold', size, block = false, className } = {}) {
  const base = nightButtonClass({ variant: variant === 'danger' ? 'line' : variant, size: size === 'sm' || size === 'xs' ? 'sm' : undefined, block });
  return [base, variant === 'danger' ? styles.danger : null, size === 'xs' ? styles.xs : null, styles.nowrap, className].filter(Boolean).join(' ');
}

export default function Button({ href, variant = 'gold', size, block, className, children, type = 'button', ...rest }) {
  const classes = buttonClass({ variant, size, block, className });
  if (href) {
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
