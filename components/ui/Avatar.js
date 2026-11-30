import styles from './Avatar.module.css';

const TONES = [null, 't2', 't3', 't4'];

function tone(seed) {
  const text = String(seed ?? '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length];
}

// A small round face for lists and tables: the photo, or a plain disc (the
// same tone for the same person). Use Portrait for the large 4:5 frame.
//   src, seed, size (px, default 34), alt ('' when the name is beside it)
export default function Avatar({ src, seed, size = 34, alt = '', className }) {
  const style = size === 34 ? undefined : { '--avatar-size': `${size}px` };
  const classes = [styles.avatar, src ? null : styles[tone(seed)], className].filter(Boolean).join(' ');
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className={classes} style={style} src={src} alt={alt} loading="lazy" decoding="async" /> : <i className={classes} style={style} aria-hidden="true" />;
}
