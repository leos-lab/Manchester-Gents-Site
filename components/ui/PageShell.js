import styles from './PageShell.module.css';

// The frame of a member page: the nav (usually over the cover), <main>, then
// the footer, at least the window's height so the footer sits at the bottom.
// Carries the night colours (components/night tokens) for everything inside.
export default function PageShell({ as: Tag = 'div', className, children, ...rest }) {
  return (
    <Tag className={[styles.shell, className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </Tag>
  );
}
