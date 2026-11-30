import styles from './Portrait.module.css';

const TONES = ['p1', 'p2', 'p3', 'p4'];

function tone(seed) {
  const text = String(seed ?? '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length];
}

// A member's public photo in a 4:5 frame, or a soft lamplit placeholder
// (the same one for the same member). Never the private reference photo.
//   src   the public avatar URL, or null
//   seed  the member id
//   alt   '' when the name is shown next to it
export default function Portrait({ src, seed, alt = '', priority = false, className }) {
  return (
    <span className={[styles.portrait, src ? null : styles[tone(seed)], className].filter(Boolean).join(' ')}>
      {src ? (
        // Pinstripe serves sized images; Workers has no image optimiser.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" />
      ) : null}
    </span>
  );
}
