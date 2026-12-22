'use client';

import { firstLine, quoteContent, quoteLabel, replyingTo } from '@/lib/chatReplies';
import styles from './ChatApp.module.css';

// Replies in the website chat, as in the app (mobile/src/components/chat/
// ReplyQuote.js and ComposerStrip.js):
// - ReplyQuote: the quote at the top of a reply's bubble. Clicking it jumps
//   to the original; one from someone you've blocked can't be opened.
// - ComposerStrip: "Replying to Sam" or "Editing message" above the box.

// A chat photo, small: the private ones through the website (it checks
// you're in the chat), by the id of the message they're in.
function thumbSrc(id, imageUrl) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('pinstripe:')) return `/api/v1/chat/messages/${encodeURIComponent(id)}/image?v=thumb`;
  return /^https?:\/\//.test(imageUrl) ? imageUrl : null;
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

export function ReplyQuote({ replyTo, mine, onOpen }) {
  const content = quoteContent(replyTo);
  if (!content) return null;
  const className = `${styles.quote} ${mine ? styles.quoteMine : ''}`;
  const thumb = content.photo ? thumbSrc(replyTo.id, replyTo.imageUrl) : null;
  const inner = content.hidden ? (
    <em className={styles.quoteHidden}>{content.label}</em>
  ) : (
    <>
      <span className={styles.quoteWords}>
        <b>{content.name}</b>
        <span className={styles.quoteText}>
          {content.location ? <PinIcon /> : null}
          {content.text}
        </span>
      </span>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className={styles.quoteThumb} loading="lazy" />
      ) : null}
    </>
  );
  if (!content.tappable) {
    return (
      <span className={className} aria-label={quoteLabel(replyTo)} role="note">
        {inner}
      </span>
    );
  }
  return (
    <button type="button" className={className} onClick={onOpen} aria-label={`${quoteLabel(replyTo)}. Show the original message`}>
      {inner}
    </button>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

// mode: { kind: 'reply' | 'edit', message }.
export function ComposerStrip({ mode, myId, onCancel }) {
  if (!mode) return null;
  const { kind, message } = mode;
  const editing = kind === 'edit';
  const line = firstLine(message);
  const thumb = !message.deleted ? thumbSrc(message.id, message.imageUrl) : null;
  return (
    <div className={styles.strip} role="status">
      <span className={styles.stripBar} aria-hidden="true" />
      <span className={styles.stripWords}>
        <b>{editing ? 'Editing message' : replyingTo(message, myId)}</b>
        {line ? <span>{line}</span> : null}
      </span>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className={styles.quoteThumb} />
      ) : null}
      <button type="button" className={styles.stripCancel} onClick={onCancel} aria-label={editing ? 'Cancel edit' : 'Cancel reply'} title={editing ? 'Cancel edit' : 'Cancel reply'}>
        <CloseIcon />
      </button>
    </div>
  );
}
