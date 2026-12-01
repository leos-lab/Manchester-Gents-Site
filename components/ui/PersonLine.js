import Link from 'next/link';
import Avatar from './Avatar';
import styles from './PersonLine.module.css';

// A person in a list: their face, name, a quieter line ("@handle"), and an
// optional gold note for something that needs attention.
//   name, line, note, src (face), href, size (seed is no longer used)
export default function PersonLine({ name, line, note, src, seed, href, size = 34, className }) {
  const body = (
    <>
      <Avatar src={src} name={name} size={size} />
      <span className={styles.words}>
        <b className={styles.name}>{name}</b>
        {line ? <span className={styles.line}>{line}</span> : null}
        {note ? <span className={styles.note}>{note}</span> : null}
      </span>
    </>
  );
  const classes = [styles.person, className].filter(Boolean).join(' ');
  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <span className={classes}>{body}</span>
  );
}
