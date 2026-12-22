'use client';

import { useEffect, useId, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import SearchField from '@/components/ui/SearchField';
import UiAvatar from '@/components/ui/Avatar';
import { ChatSearch, countLine, senderName, snippetParts } from '@/lib/chatSearch';
import { arrowTo, nextResult } from '@/lib/chatSearchKeys';
import styles from './ChatApp.module.css';

export function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </svg>
  );
}

// Search inside the open chat, as the app's app/chat-search.js: a field, and
// the messages with those words in them, newest first. Picking one takes the
// chat to it (ChatApp's openMessage).
//
// On a computer it's a panel beside the conversation (a non-modal dialog); on
// a phone (`sheet`) it's modal and fills the screen. Arrows move between the
// field and the results, Enter opens one, Escape closes it, and ChatApp gives
// focus back to whatever opened it.
//
//   client, roomId, roomKind, myId
//   sheet    fills the screen (phones)
//   when     how a time is shown (as in the chats list)
//   onPick   (result) opens the chat at it
//   onClose
//   ref      { focus, hasFocus, drop }: the field, and taking out results
//            that are gone (deleted, or from someone just blocked)
export default function SearchPanel({ ref, client, roomId, roomKind, myId, sheet, when, onPick, onClose }) {
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const listRef = useRef(null);
  const titleId = useId();
  const fieldId = useId();
  const [search] = useState(() => new ChatSearch({ ask: (q, before) => client.search(roomId, q, before) }));
  const { q, status, results, foundFor, more, loadingMore, error } = useSyncExternalStore(search.subscribe, search.getState, search.getState);
  const [picked, setPicked] = useState(null);
  const field = () => dialogRef.current?.querySelector('input');

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        field()?.focus();
        field()?.select();
      },
      hasFocus: () => Boolean(field()) && document.activeElement === field(),
      drop: (gone) => search.drop(gone)
    }),
    [search]
  );
  useEffect(() => () => search.stop(), [search]);
  useEffect(() => client.on('ready', () => search.online()), [client, search]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Open it (a sheet is modal), ready to type.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (!dialog.open) {
      if (sheet) dialog.showModal();
      else dialog.show();
    }
    field()?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [sheet]);

  // New results start at the top; more of them load near the end (also when
  // the first ones don't fill a tall panel).
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [foundFor]);
  const nearEnd = () => {
    const el = bodyRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 300) search.loadMore();
  };
  useEffect(nearEnd, [results, search]);

  const pick = (message) => {
    setPicked(message.id);
    onPick(message);
  };

  const onKeyDown = (e) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    // A side panel isn't modal, so the browser doesn't close it on Escape.
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const rows = [...(listRef.current?.querySelectorAll('button') || [])];
    const inField = e.target === field();
    const at = rows.indexOf(e.target);
    if (!inField && at === -1) return;
    if (inField && e.key === 'Enter') {
      e.preventDefault();
      // Not the results of the words before, while these are looked for.
      const next = status === 'done' && foundFor === q ? nextResult(results, picked) : null;
      if (next) pick(next);
      return;
    }
    const to = arrowTo(e.key, at, rows.length);
    if (to === null) return;
    e.preventDefault();
    (to === -1 ? field() : rows[to]).focus();
  };

  let note = null;
  if (error && !results.length) {
    note = (
      <div className={styles.searchNote} role="alert">
        <b>{error.title}</b>
        {error.message}
        {error.offline ? null : (
          <div>
            <button type="button" onClick={() => search.retry()}>
              Try again
            </button>
          </div>
        )}
      </div>
    );
  } else if (status === 'loading' && !results.length) {
    note = <p className={styles.searchNote}>Searching…</p>;
  } else if (status === 'done' && !results.length) {
    note = (
      <p className={styles.searchNote}>
        <b>No messages found</b>
        Nothing here matches “{foundFor}”.
        {/* Search starts where they joined, though they can scroll back further. */}
        {roomKind === 'DIRECT' ? null : ' Messages from before you joined aren’t searched.'}
      </p>
    );
  } else if (status === 'idle') {
    note = <p className={styles.searchNote}>Type at least two characters of a message.</p>;
  }

  return (
    <dialog
      ref={dialogRef}
      className={`${styles.messageInfo} ${styles.searchPanel}`}
      data-sheet={sheet ? 'true' : undefined}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Closed by the browser itself, as in MessageInfoPanel.
      onClose={(e) => mounted.current && !e.currentTarget.open && onClose()}
      onKeyDown={onKeyDown}
    >
      <div className={styles.messageInfoPanel}>
        <div className={styles.messageInfoHead}>
          <h2 id={titleId}>Search this chat</h2>
          <button type="button" className={styles.stripCancel} onClick={onClose} aria-label="Close search" title="Close">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className={styles.searchField}>
          <SearchField
            action={null}
            id={fieldId}
            label="Search messages in this chat"
            placeholder="Search messages"
            enterKeyHint="search"
            onChange={(e) => {
              setPicked(null);
              search.type(e.target.value);
            }}
          />
        </div>
        <p className={styles.srOnly} role="status">
          {status === 'done' ? countLine({ results, more }) : ''}
        </p>
        <div className={styles.searchBody} ref={bodyRef} onScroll={nearEnd} aria-busy={status === 'loading'}>
          {note}
          {results.length ? (
            <ul className={styles.searchResults} ref={listRef} aria-label="Messages found">
              {results.map((message) => (
                <li key={message.id}>
                  <Result
                    message={message}
                    words={foundFor}
                    myId={myId}
                    when={when}
                    current={message.id === picked}
                    onPick={() => pick(message)}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {loadingMore ? <p className={styles.searchNote}>Loading more…</p> : null}
          {results.length && error ? (
            <div className={styles.searchNote} role="alert">
              {error.offline ? error.title : 'Couldn’t load more.'}
              <div>
                <button type="button" onClick={() => search.retry()}>
                  Try again
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}

// Who, when, and the words around the match.
function Result({ message, words, myId, when, current, onPick }) {
  return (
    <button type="button" className={styles.searchResult} aria-current={current ? 'true' : undefined} onClick={onPick}>
      <UiAvatar src={message.sender?.photoUrl} name={message.sender?.name || 'Former member'} size={36} />
      <span className={styles.searchWords}>
        <span className={styles.searchTop}>
          <b>{senderName(message, myId)}</b>
          <span>{when(message.createdAt)}</span>
        </span>
        <span className={styles.searchSnippet}>
          {message.photo ? 'Photo: ' : ''}
          {snippetParts(message.body, words).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : part.text))}
        </span>
      </span>
    </button>
  );
}
