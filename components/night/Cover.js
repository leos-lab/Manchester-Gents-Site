import CoverImage from './CoverImage';
import styles from './Cover.module.css';

const SIZES = new Set(['hero', 'short', 'band', 'thumb']);

// A night's cover, full width, with its words on top.
//
//   <Cover cover={await coverForEvent(event)} seed={event.id} top={<NavBar />}
//          aside={<CoverAside title="34 going">6 places left</CoverAside>}>
//     <NightSentence sub="Thursday 16 January at The Lodge…">Sixteen days until…</NightSentence>
//     <ButtonRow>…</ButtonRow>
//   </Cover>
//
// cover    from lib/covers.js ({ url, focus, mobileFocus, credit }) or null for
//          the night-time placeholder
// seed     anything stable (the event id) so a night keeps the same placeholder
// size     'hero' (home, event page: 640px tall), 'short' (480px: not found,
//          smaller event headers), 'band' (300px strip above a page: profile,
//          long-form pages) or 'thumb' (a small square: chat rooms, notifications;
//          set its size with style={{ '--cover-thumb': '44px' }})
// top      what sits over the top of the picture, usually the nav
// credit   the line in the top right; defaults to cover.credit, false hides it
// aside    the right-hand column (stacks under the words on a phone)
// stackAside  stack it under the words below 1100px too (beside the admin sidebar)
// children the words, bottom left
// A thumbnail asks Pinstripe for its small version (v=thumb, about 20 KB)
// rather than the page-width one.
function thumbCover(cover) {
  if (!cover?.url || cover.srcSet || !/\/api\/photos\/[^/]+\/file\b/.test(cover.url)) return cover;
  try {
    const url = new URL(cover.url);
    url.searchParams.set('v', 'thumb');
    return { ...cover, url: url.toString() };
  } catch {
    return cover;
  }
}

export default function Cover({
  cover = null,
  seed,
  size = 'hero',
  top = null,
  credit,
  aside = null,
  stackAside = false,
  alt = '',
  priority,
  as: Tag = 'section',
  className,
  style,
  children,
  ...rest
}) {
  const kind = SIZES.has(size) ? size : 'hero';
  if (kind === 'thumb') {
    return (
      <span className={[styles.thumb, className].filter(Boolean).join(' ')} style={style} {...rest}>
        <CoverImage cover={thumbCover(cover)} seed={seed} alt={alt} crop="wide" sizes="160px" />
      </span>
    );
  }
  const creditLine = credit === false ? null : credit ?? cover?.credit ?? null;
  return (
    <Tag className={[styles.cover, styles[kind], className].filter(Boolean).join(' ')} style={style} {...rest}>
      <span className={styles.picture}>
        <CoverImage cover={cover} seed={seed} alt={alt} priority={priority ?? kind === 'hero'} />
      </span>
      {top ? <div className={styles.top}>{top}</div> : null}
      {creditLine ? <p className={[styles.credit, top ? styles.creditUnderTop : null].filter(Boolean).join(' ')}>{creditLine}</p> : null}
      {children || aside ? (
        <div className={[styles.body, aside ? styles.withAside : null, aside && stackAside ? styles.stackAside : null].filter(Boolean).join(' ')}>
          <div className={styles.words}>{children}</div>
          {aside ? <div className={styles.aside}>{aside}</div> : null}
        </div>
      ) : null}
    </Tag>
  );
}

// The right-hand column of a cover: an optional row of faces, a bold line,
// then a quieter one. "34 going / 6 places left".
export function CoverAside({ faces = null, title, children }) {
  return (
    <>
      {faces}
      {title ? <b className={styles.asideTitle}>{title}</b> : null}
      {children}
    </>
  );
}
