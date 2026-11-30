import styles from './Avatar.module.css';

function hash(seed) {
  const text = String(seed ?? '');
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) >>> 0;
  return value;
}

const DISC_TONES = [null, 't2', 't3', 't4'];
const PORTRAIT_TONES = ['p1', 'p2', 'p3', 'p4'];

// A member's public photo (never the private reference photo), or a plain
// placeholder in the same tone for the same person.
//   src       the photo URL, or null
//   seed      anything stable (the member id, a name) to pick the tone
//   shape     'round' (default): a small face for lists, tables and rows of
//             faces; 'portrait': the large 4:5 frame (members wall, a
//             member's profile) with a soft lamplit placeholder
//   size      px, round only (default 34)
//   ring      round only: false drops the thin gold ring (a stack of faces)
//   alt       '' when the name is beside it
//   priority  load at once (the first portrait on a page)
export default function Avatar({ src, seed, shape = 'round', size = 34, ring = true, alt = '', priority = false, className }) {
  if (shape === 'portrait') {
    return (
      <span className={[styles.portrait, src ? null : styles[PORTRAIT_TONES[hash(seed) % PORTRAIT_TONES.length]], className].filter(Boolean).join(' ')}>
        {src ? (
          // Pinstripe serves sized images; Workers has no image optimiser.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
        ) : null}
      </span>
    );
  }
  const style = size === 34 ? undefined : { '--avatar-size': `${size}px` };
  const tone = src ? null : DISC_TONES[hash(seed) % DISC_TONES.length];
  const classes = [styles.avatar, tone ? styles[tone] : null, ring ? null : styles.noRing, className].filter(Boolean).join(' ');
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={classes} style={style} src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
  ) : (
    <i className={classes} style={style} aria-hidden="true" />
  );
}
