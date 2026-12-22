import styles from './Avatar.module.css';

// The first letter or digit of a name ("Alfie" → "A"), or null when the name
// has none ("…", "--").
export function initialOf(name) {
  const match = String(name ?? '').match(/[\p{L}\p{N}]/u);
  return match ? match[0].toLocaleUpperCase('en-GB') : null;
}

// A member's public photo (never the private reference photo). Without one,
// their first letter in Thelorin, cream on steel (the same in the app), so
// every member looks different; a plain steel disc when there's no name.
//   src       the photo URL, or null
//   name      the member's shown name (or handle), for the letter
//   seed      kept for callers that pass it; the letter comes from name
//   shape     'round' (default): a small face for lists, tables and rows of
//             faces; 'portrait': the large 4:5 frame (members wall, a
//             member's profile)
//   size      px, round only (default 34)
//   ring      round only: false drops the thin gold ring (a stack of faces)
//   alt       '' when the name is beside it
//   priority  load at once (the first portrait on a page)
export default function Avatar({ src, name, shape = 'round', size = 34, ring = true, alt = '', priority = false, className }) {
  const letter = src ? null : initialOf(name);
  if (shape === 'portrait') {
    return (
      <span className={[styles.portrait, src ? null : styles.blank, className].filter(Boolean).join(' ')}>
        {src ? (
          // Pinstripe serves sized images; Workers has no image optimiser.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
        ) : letter ? (
          <span className={styles.letter} aria-hidden="true">
            {letter}
          </span>
        ) : null}
      </span>
    );
  }
  const style = size === 34 ? undefined : { '--avatar-size': `${size}px` };
  const classes = [styles.avatar, ring ? null : styles.noRing, className].filter(Boolean).join(' ');
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={classes} style={style} src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
  ) : (
    <i className={`${classes} ${styles.initial}`} style={style} aria-hidden="true">
      {letter}
    </i>
  );
}
