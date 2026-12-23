import Link from 'next/link';
import CoverImage from './CoverImage';
import { posterSerif } from './posterSerif';
import styles from './NightStrip.module.css';

// An upcoming night as a strip with its own cover: name in Thelorin, the
// date and venue under it, and where things stand on the right.
//
// title    the night's name
// when     "Friday 24 January at Albert's Schloss, from half past seven"
// status   { title: '12 places left', text: '4 places left', tagline: 'Kilts welcome, not required', highlight }
//          (tagline: the night's one-liner, in the poster's serif)
//          (highlight: true shows the title in gold, e.g. "You're going")
// cover    from lib/covers.js, or null for the night-time placeholder
// seed     the event id, so the placeholder stays the same
// size     'big' (the next one in a list) or 'default'
// plain    no picture at all: a night with no venue yet
// href     makes the whole strip a link
// as       the name's element, default 'h3'
export default function NightStrip({
  title,
  when,
  status,
  cover = null,
  seed,
  size = 'default',
  plain = false,
  href,
  as: NameTag = 'h3',
  className
}) {
  const classes = [styles.strip, size === 'big' ? styles.big : null, plain ? styles.plain : null, href ? styles.linked : null, className]
    .filter(Boolean)
    .join(' ');
  const inner = (
    <>
      {plain ? null : <CoverImage cover={cover} seed={seed ?? title} crop="wide" sizes="(max-width: 640px) 100vw, 60vw" className={styles.picture} />}
      <div className={styles.words}>
        <NameTag className={styles.name}>{title}</NameTag>
        {when ? <p className={styles.when}>{when}</p> : null}
      </div>
      {status && (status.title || status.text || status.tagline) ? (
        <p className={styles.status}>
          {status.title ? <b className={status.highlight ? styles.highlight : undefined}>{status.title}</b> : null}
          {status.text}
          {status.tagline ? <span className={`${posterSerif.className} ${styles.tagline}`}>{status.tagline}</span> : null}
        </p>
      ) : null}
    </>
  );
  return href ? (
    <Link href={href} className={classes}>
      {inner}
    </Link>
  ) : (
    <div className={classes}>{inner}</div>
  );
}

// A column of strips.
export function NightStrips({ children, className }) {
  return <div className={[styles.strips, className].filter(Boolean).join(' ')}>{children}</div>;
}
