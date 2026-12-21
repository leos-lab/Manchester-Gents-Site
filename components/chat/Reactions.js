'use client';

import UiAvatar from '@/components/ui/Avatar';
import { QUICK_REACTIONS, emojiName, groupReactions, pillEmojis, pillLabel, reactLabel } from '@/lib/chatReactions';
import styles from './ChatApp.module.css';

// Reactions in the website chat, as in the app (mobile/src/components/chat/
// ReactionBar.js, ReactionPill.js and app/message-info.js's list):
// - QuickReactions: the six and a "+" for the full picker.
// - ReactionPill: under a bubble, up to three emojis and the total; it opens
//   Message info at its Reactions (components/chat/MessageInfoPanel.js).
// - ReactionList: who reacted with what, yours first (in Message info).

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

// The pill under a bubble: up to three emojis and the total. Clicking it
// opens Message info at its Reactions (onOpen), as the app's pill does.
export function ReactionPill({ summary, onOpen }) {
  if (!summary?.total) return null;
  return (
    <button type="button" className={`${styles.pill} ${summary.mine ? styles.pillMine : ''}`} aria-label={pillLabel(summary)} onClick={onOpen}>
      <span aria-hidden="true">{pillEmojis(summary).join('')}</span>
      <span aria-hidden="true" className={styles.pillCount}>
        {summary.total}
      </span>
    </button>
  );
}

// Who reacted with what (Message info's Reactions, components/chat/
// MessageInfoPanel.js): one group per emoji, yours first, then the most
// used. Your own row takes your reaction off (onRemove; null where you can't
// react: a closed or read-only chat), and says "Removing…" while it does.
export function ReactionList({ people, myId, onRemove, removing = false }) {
  const groups = groupReactions(people || [], myId);
  return groups.map((group) => (
    <section key={group.emoji} className={styles.whoGroup}>
      <h4>
        {group.emoji} {group.people.length}
      </h4>
      <ul>
        {group.people.map((person, i) => {
          const mine = person.user?.id === myId;
          const removable = mine && Boolean(onRemove);
          const who = (
            <>
              <UiAvatar src={person.user?.photoUrl} name={person.user?.name || 'Former member'} size={36} />
              <span className={styles.whoName2}>
                {mine ? `${person.user?.name || 'You'} (you)` : person.user?.name || 'Former member'}
                {removable ? (
                  <small>
                    {removing ? (
                      'Removing…'
                    ) : (
                      <>
                        <span className={styles.onTouch}>Tap to remove</span>
                        <span className={styles.onPointer}>Click to remove</span>
                      </>
                    )}
                  </small>
                ) : null}
              </span>
            </>
          );
          return (
            <li key={person.user?.id ?? `former-${i}`}>
              {removable ? (
                <button
                  type="button"
                  className={styles.whoRow}
                  aria-label={removing ? 'Removing your reaction' : `Remove your ${emojiName(person.emoji)} reaction`}
                  aria-disabled={removing || undefined}
                  onClick={() => !removing && onRemove()}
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
  ));
}
