'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import Avatar from '@/components/ui/Avatar';
import { EMPTY_DRAFT, changeDraft, insertMention, mentionQuery, pickerSays } from '@/lib/chatMentions';
import { MAX_BODY } from '@/lib/chatReplies';
import { useMentionPeople } from '@/lib/useMentionPeople';
import styles from './ChatApp.module.css';

// The message box and its Send button. What's typed lives in `store`
// (lib/chatDraft.js), so typing re-renders this and not the conversation.
// Typing "@" at the start of a word lists who can be mentioned, above the
// box: ↑ and ↓ move, Enter or Tab chooses, Escape closes it (and nothing
// else: the chat's own Escape ignores a key already used).
//   inputRef    the textarea
//   mentionsIn  the chat to offer people from, or null (no mentions in DMs)
//   canSend     (text) => whether Send is on
//   onTyping    something was typed
//   onSend      Enter (with a keyboard and mouse: on a phone it's a new line),
//               or the button (the form's submit)
//   onKeyDown   any other key, as the textarea gets it
const finePointer = () => window.matchMedia('(pointer: fine)').matches;

// A press on one of these leaves the focus, and a phone's keyboard, with the
// box. Both events: Safari still moves the focus on the mousedown it sends
// after a touch, whatever pointerdown said.
const keepFocus = { onPointerDown: (e) => e.preventDefault(), onMouseDown: (e) => e.preventDefault() };

export default function MessageBox({ store, client, mentionsIn, inputRef, placeholder, label, sendLabel, sendText, canSend, onTyping, onSend, onKeyDown }) {
  const draft = useSyncExternalStore(store.subscribe, store.get, () => EMPTY_DRAFT);
  // The cursor, or null (nothing typed yet, or some text is selected).
  const [caret, setCaret] = useState(null);
  const [focused, setFocused] = useState(false);
  // Where the cursor goes once the box shows a draft changed here.
  const [moveCaret, setMoveCaret] = useState(null);
  // The "@" whose list was closed with Escape: it stays closed.
  const [dismissed, setDismissed] = useState(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef(null);

  const asking = mentionsIn && focused ? mentionQuery(draft, caret) : null;
  const start = asking?.start ?? null;
  useEffect(() => {
    setDismissed((at) => (at === start ? at : null));
  }, [start]);
  const people = useMentionPeople({ client, roomId: mentionsIn, query: asking && dismissed !== start ? asking.query : null });
  const count = people.length;
  const query = asking?.query ?? null;
  useEffect(() => {
    setActive(0);
  }, [query, start]);
  const current = Math.min(active, count - 1);
  useEffect(() => {
    if (current >= 0) listRef.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  useLayoutEffect(() => {
    if (moveCaret) inputRef.current?.setSelectionRange(moveCaret.caret, moveCaret.caret);
  }, [moveCaret, inputRef]);
  // A draft changed here (a mention put in, or taken out whole) rather than
  // by the browser: the cursor is put where it belongs.
  const place = ({ text, mentions, caret: at }) => {
    store.set({ text, mentions });
    setCaret(at);
    setMoveCaret({ caret: at });
  };

  const choose = (person) => {
    const next = asking && insertMention(store.get(), { start: asking.start, caret }, person, MAX_BODY);
    if (next) place(next);
  };

  const onChange = (e) => {
    const { value, selectionStart } = e.target;
    const next = changeDraft(store.get(), value, [selectionStart]);
    if (next.adjusted) place(next);
    else {
      store.set({ text: next.text, mentions: next.mentions });
      setCaret(selectionStart);
    }
    onTyping();
  };

  const onKey = (e) => {
    const plain = !e.nativeEvent.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey;
    if (count && plain) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((current + (e.key === 'ArrowDown' ? 1 : count - 1)) % count);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
        e.preventDefault();
        choose(people[current]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissed(start);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && finePointer()) {
      onSend(e);
      return;
    }
    onKeyDown(e);
  };

  return (
    <>
      {count ? (
        <ul className={styles.mentionList} id={listId} ref={listRef} role="listbox" aria-label="People to mention">
          {people.map((person, i) => (
            // The box keeps the focus and has the keys (aria-activedescendant).
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={person.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              className={styles.mentionOption}
              {...keepFocus}
              onClick={() => choose(person)}
            >
              <Avatar name={person.name} src={person.photoUrl} size={32} />
              <b>{person.name}</b>
              {person.handle ? <span>@{person.handle}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <span className={styles.srOnly} role="status">
        {pickerSays(people)}
      </span>
      <textarea
        ref={inputRef}
        className={styles.input}
        value={draft.text}
        onChange={onChange}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart === e.currentTarget.selectionEnd ? e.currentTarget.selectionStart : null)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKey}
        rows={1}
        maxLength={MAX_BODY}
        placeholder={placeholder}
        aria-label={label}
        aria-autocomplete={mentionsIn ? 'list' : undefined}
        aria-controls={count ? listId : undefined}
        aria-activedescendant={count ? `${listId}-${current}` : undefined}
      />
      {/* Pressing Send doesn't take focus from the box, so a phone keeps its keyboard. */}
      <button type="submit" className={styles.send} disabled={!canSend(draft.text)} {...keepFocus} aria-label={sendLabel}>
        {sendText}
      </button>
    </>
  );
}
