'use client';

import { useState } from 'react';
import Link from 'next/link';
import { cardLabel, cardLink, previewImage, siteLabel } from '@/lib/chatLinks';
import styles from './ChatApp.module.css';

// The card under a message with a link, as the app's src/components/chat/
// LinkPreviewCard.js: the picture (16:9, in a muted colour while it loads,
// gone if it can't load), the site's name, the title and up to two lines of
// description. It sits in the bubble under the words, in the bubble's own
// tones.
// - Our own pages (lib/chatLinks.js) open on the site with next/link; any
//   other link opens in a new tab. Not http(s): the card, but no link.
// - The picture is only ever our own preview-picture route (same origin).
// - A long press on a touch screen opens the message's menu (ChatApp's
//   press handlers on the bubble), and the lift that follows doesn't follow
//   the link.
//   preview  the message's preview { url, kind, title, description, siteName, imagePath }
//   mine     in your own (gold) bubble
export default function LinkPreviewCard({ preview, mine }) {
  const [failed, setFailed] = useState(null); // the picture that didn't load
  if (!preview?.title) return null;
  const image = previewImage(preview.imagePath);
  const showImage = Boolean(image) && failed !== image;
  const siteHost = typeof window !== 'undefined' ? window.location.host : '';
  const link = cardLink(preview, siteHost);
  const className = `${styles.linkCard} ${mine ? styles.linkCardMine : ''}`;
  const content = (
    <>
      {showImage ? (
        <span className={styles.linkCardImage}>
          {/* A same-origin picture of the link: decorative, the words say what it is. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(image)} />
        </span>
      ) : null}
      <span className={styles.linkCardWords}>
        <span className={styles.linkCardSite}>{siteLabel(preview)}</span>
        <span className={styles.linkCardTitle}>{preview.title}</span>
        {preview.description ? <span className={styles.linkCardDescription}>{preview.description}</span> : null}
      </span>
    </>
  );
  if (!link) return <span className={className}>{content}</span>;
  if (link.type === 'internal') {
    return (
      <Link href={link.href} className={className} aria-label={cardLabel(preview)} draggable={false}>
        {content}
      </Link>
    );
  }
  return (
    <a href={link.href} className={className} aria-label={cardLabel(preview)} target="_blank" rel="noopener noreferrer" draggable={false}>
      {content}
    </a>
  );
}
