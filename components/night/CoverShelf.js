import Link from 'next/link';
import CoverImage from './CoverImage';
import { placeholderVariants } from './placeholder';
import styles from './CoverShelf.module.css';

// Split a name over two lines as evenly as possible ("January / Social",
// "Black Tie / Night", "Summer / Garden Party"); one word stays as it is.
export function shelfTitleLines(title) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [words.join(' ')];
  let best = null;
  for (let i = 1; i < words.length; i += 1) {
    const first = words.slice(0, i).join(' ');
    const second = words.slice(i).join(' ');
    const diff = Math.abs(first.length - second.length);
    if (!best || diff < best.diff || (diff === best.diff && first.length > best.first.length)) best = { diff, first, second };
  }
  return [best.first, best.second];
}

// Past (or shared) nights as a shelf of 3:4 covers: the name over the top,
// two small facts along the bottom.
//
// nights   [{ id, href?, title, cover?, left?, right?, highlight?, soon? }]
//          left / right: the two bottom facts ("16 Jan", "112 photos");
//          highlight: show `right` in gold ("Both going");
//          soon: a gold outline (a night still to come)
// columns  4 (default), 5, 6, 3 or 2 on a wide screen; two (or three) on a phone
// size     'default' or 'small' (smaller names, the facts stacked)
// label    accessible name for the list
export default function CoverShelf({ nights = [], columns = 4, size = 'default', label, className }) {
  if (!nights.length) return null;
  const cols = [2, 3, 4, 5, 6].includes(columns) ? columns : 4;
  const small = size === 'small' || cols >= 5;
  // Nights without a cover: no two placeholders side by side look the same.
  const variants = placeholderVariants(nights.map((night) => night.id ?? night.title), Math.min(cols, 4) - 1);
  return (
    <ul
      className={[styles.shelf, styles[`cols${cols}`], small ? styles.small : null, className].filter(Boolean).join(' ')}
      aria-label={label}
    >
      {nights.map((night, i) => {
        const [first, second] = shelfTitleLines(night.title);
        const inner = (
          <>
            <CoverImage cover={night.cover} seed={night.id ?? night.title} variant={variants[i]} crop="tall" sizes="(max-width: 640px) 50vw, 25vw" className={styles.picture} />
            <span className={styles.title}>
              {first}
              {second ? (
                <>
                  <br />
                  {second}
                </>
              ) : null}
            </span>
            {night.left || night.right ? (
              <span className={styles.meta}>
                <span>{night.left}</span>
                <span className={night.highlight ? styles.highlight : undefined}>{night.right}</span>
              </span>
            ) : null}
          </>
        );
        const classes = [styles.issue, night.soon ? styles.soon : null].filter(Boolean).join(' ');
        return (
          <li key={night.id ?? `${night.title}-${i}`} className={styles.item}>
            {night.href ? (
              <Link href={night.href} className={`${classes} ${styles.linked}`}>
                {inner}
              </Link>
            ) : (
              <div className={classes}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
