import { posterSerif } from './posterSerif';
import styles from './NightSentence.module.css';

// The one big line: a night's name, or a sentence ("Sixteen days until the
// January Social."). In Thelorin, balanced across its lines, with the plain
// line under it.
//
// children  the name (nightHeadline().title in lib/tonight.js) or sentence (nightSentence())
// tagline   a night's one-liner, as a subtitle between the two, optional
// sub       the line underneath (string or node), optional
// tone      'cream' (default) or 'gold' (tonight, and a night's own name)
// size      'hero' (92px on a desktop, 54px on a phone), 'page' (64px: page
//           titles like "Past nights") or 'compact' (44px: strips, chat banner)
// as        heading level, default h1
export default function NightSentence({ children, tagline = null, sub = null, tone = 'cream', size = 'hero', as: Tag = 'h1', className, subClassName }) {
  const classes = [styles.say, styles[size] || styles.hero, tone === 'gold' ? styles.gold : null, className].filter(Boolean).join(' ');
  return (
    <>
      <Tag className={classes}>{children}</Tag>
      {tagline ? <p className={`${posterSerif.className} ${styles.tagline}`}>{tagline}</p> : null}
      {sub ? <p className={[styles.sub, styles[`sub_${size}`], subClassName].filter(Boolean).join(' ')}>{sub}</p> : null}
    </>
  );
}
