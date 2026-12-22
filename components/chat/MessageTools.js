'use client';

import { QuickReactions } from './Reactions';
import styles from './ChatApp.module.css';

// A message's actions in the website chat.
// - On a computer: a small toolbar beside the bubble when it's hovered or
//   has keyboard focus: React (the quick row), Reply, and More (the menu).
//   Right-clicking the bubble opens More too (ChatApp).
// - On a touch screen: only More shows; pressing and holding the bubble
//   opens it (ChatApp). Its menu is a sheet along the bottom, with the quick
//   row at the top, as the app's menu has.
//
// items: [{ key, label, run, danger }] in order (ChatApp's messageMenuItems).
// The popups are <details data-pop>: ChatApp closes them on Escape and on a
// click outside, and places them (placeMenu) so they're never cut off.

function SmileIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14.2c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2" />
      <circle cx="9.2" cy="10" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="10" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ReplyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 8L5 12.5l5 4.5" />
      <path d="M5.5 12.5h8a5 5 0 0 1 5 5V19" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

// Closes the popup a button is in and gives focus back to its toggle.
function closePop(e) {
  const pop = e.currentTarget.closest('details');
  if (!pop) return;
  pop.removeAttribute('open');
  pop.querySelector('summary')?.focus();
}

export default function MessageTools({ messageId, summaryLine, mine, canReact, onReact, onMoreEmojis, canReply, onReply, items, placeMenu }) {
  const hasMenu = canReact || items.length > 0;
  if (!hasMenu && !canReply) return null;
  return (
    <div className={styles.tools} data-tools>
      {canReact ? (
        <details data-pop className={`${styles.menu} ${styles.reactPop}`} onToggle={placeMenu}>
          <summary aria-label="React" title="React">
            <SmileIcon />
          </summary>
          <div>
            <QuickReactions
              mine={mine}
              onPick={(emoji, e) => {
                closePop(e);
                onReact(emoji);
              }}
              onMore={(e) => {
                closePop(e);
                onMoreEmojis();
              }}
            />
          </div>
        </details>
      ) : null}
      {canReply ? (
        <button type="button" className={styles.toolButton} aria-label="Reply" title="Reply" onClick={onReply}>
          <ReplyIcon />
        </button>
      ) : null}
      {hasMenu ? (
        <details data-pop id={`more-${messageId}`} className={`${styles.menu} ${styles.moreMenu}`} onToggle={placeMenu}>
          <summary aria-label="More options" title="More">
            <DotsIcon />
          </summary>
          <div>
            {/* On a phone the menu is a sheet over the thread: say which message it's for. */}
            <p className={styles.menuQuote}>{summaryLine}</p>
            {canReact ? (
              <div className={styles.menuReactions}>
                <QuickReactions
                  mine={mine}
                  onPick={(emoji, e) => {
                    closePop(e);
                    onReact(emoji);
                  }}
                  onMore={(e) => {
                    closePop(e);
                    onMoreEmojis();
                  }}
                />
              </div>
            ) : null}
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                className={item.danger ? styles.menuDanger : undefined}
                onClick={(e) => {
                  closePop(e);
                  item.run();
                }}
              >
                {item.label}
              </button>
            ))}
            <button type="button" className={styles.menuCancel} onClick={closePop}>
              Cancel
            </button>
          </div>
        </details>
      ) : null}
    </div>
  );
}
