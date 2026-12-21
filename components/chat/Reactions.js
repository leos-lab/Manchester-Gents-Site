'use client';

import { useEffect, useState } from 'react';
import UiAvatar from '@/components/ui/Avatar';
import { QUICK_REACTIONS, emojiName, groupReactions, pillEmojis, pillLabel, reactLabel } from '@/lib/chatReactions';
import styles from './ChatApp.module.css';

// Reactions in the website chat, as in the app (mobile/src/components/chat/
// ReactionBar.js, ReactionPill.js and app/message-info.js's list):
// - QuickReactions: the six and a "+" for the full picker.
// - ReactionPill: under a bubble, up to three emojis and the total; it opens
//   who reacted with what (a popover, a sheet on phones), yours first.

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

// The quick row. `mine` (your reaction) is ringed in gold; picking it again
// takes it off (the chat works that out with nextReaction). onPick(emoji,
// event) and onMore(event) get the click, to close the popup they're in.
export function QuickReactions({ mine, onPick, onMore }) {
  return (
    <div className={styles.quickRow} role="group" aria-label="React">
      {QUICK_REACTIONS.map(({ emoji }) => (
        <button
          key={emoji}
          type="button"
          className={`${styles.quickEmoji} ${mine === emoji ? styles.quickMine : ''}`}
          aria-label={reactLabel(emoji)}
          aria-pressed={mine === emoji}
          title={reactLabel(emoji)}
          onClick={(e) => onPick(emoji, e)}
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
      <button type="button" className={`${styles.quickEmoji} ${styles.quickMore}`} aria-label="More emojis" title="More emojis" onClick={onMore}>
        <PlusIcon />
      </button>
    </div>
  );
}

// The pill and who reacted. The list is asked for when it opens, and again
// whenever the message's reactions change while it's open (live).
// onRemove takes your own reaction off (null where you can't react: a
// closed or read-only chat).
export function ReactionPill({ client, message, myId, onRemove, onToggle }) {
  const summary = message.reactions;
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(summary?.counts || []);

  useEffect(() => {
    if (!open || !client) return undefined;
    let cancelled = false;
    setFailed(false);
    client
      .reactions(message.id)
      .then((list) => !cancelled && setPeople(list))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, client, message.id, key]);

  if (!summary?.total) return null;
  const groups = people ? groupReactions(people, myId) : [];
  const close = (e) => {
    const pop = e.currentTarget.closest('details');
    pop?.removeAttribute('open');
    pop?.querySelector('summary')?.focus();
  };

  return (
    <details
      data-pop
      className={`${styles.menu} ${styles.pillPop}`}
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        onToggle?.(e);
      }}
    >
      <summary className={`${styles.pill} ${summary.mine ? styles.pillMine : ''}`} aria-label={pillLabel(summary)}>
        <span aria-hidden="true">{pillEmojis(summary).join('')}</span>
        <span aria-hidden="true" className={styles.pillCount}>
          {summary.total}
        </span>
      </summary>
      <div className={styles.whoReacted} role="group" aria-label="Who reacted">
        <p className={styles.menuQuote}>Reactions</p>
        {failed ? <p className={styles.whoNote}>Couldn’t load who reacted. Try again in a moment.</p> : null}
        {!people && !failed ? <p className={styles.whoNote}>Loading…</p> : null}
        {groups.map((group) => (
          <section key={group.emoji} className={styles.whoGroup}>
            <h3>
              {group.emoji} {group.people.length}
            </h3>
            <ul>
              {group.people.map((person, i) => {
                const mine = person.user?.id === myId;
                const removable = mine && Boolean(onRemove);
                const who = (
                  <>
                    <UiAvatar src={person.user?.photoUrl} name={person.user?.name || 'Former member'} size={30} />
                    <span className={styles.whoName2}>
                      {person.user?.name || 'Former member'}
                      {mine ? ' (you)' : ''}
                      {removable ? (
                        <small>
                          <span className={styles.onTouch}>Tap to remove</span>
                          <span className={styles.onPointer}>Click to remove</span>
                        </small>
                      ) : null}
                    </span>
                  </>
                );
                return (
                  <li key={`${person.user?.id || 'former'}-${i}`}>
                    {removable ? (
                      <button
                        type="button"
                        className={styles.whoRow}
                        aria-label={`Remove your ${emojiName(person.emoji)} reaction`}
                        onClick={(e) => {
                          close(e);
                          onRemove();
                        }}
                      >
                        {who}
                      </button>
                    ) : (
                      <span className={styles.whoRow}>{who}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <button type="button" className={styles.menuCancel} onClick={close}>
          Done
        </button>
      </div>
    </details>
  );
}
