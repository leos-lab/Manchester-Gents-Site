'use client';

import { useEffect, useRef, useState } from 'react';
import { RECENT_KEY, parseRecent, pushRecent, reactLabel } from '@/lib/chatReactions';
import styles from './ChatApp.module.css';

// The full emoji picker for reactions: emoji-picker-element, loaded only the
// first time it opens (nothing on page load). Its data comes from our own
// site (public/emoji/data.json, written by scripts/emoji-data.mjs), never a
// CDN: the browser doesn't contact anyone else. It's the same set as the
// app's picker (up to Emoji 11.0).
//
// Recently used is our own list, as in the app: localStorage `mg.emoji.recent`,
// most recent first, each once, 24 at most. The picker's own favourites
// (kept in IndexedDB by how often each is used) are hidden.
//
// A modal dialog: centred on a computer, a sheet along the bottom on a phone.

const DATA_SOURCE = '/emoji/data.json';

// The picker's words, in sentence case and UK English (as the app's).
const I18N = {
  categoriesLabel: 'Categories',
  emojiUnsupportedMessage: 'This browser can’t show colour emojis.',
  favoritesLabel: 'Recently used',
  loadingMessage: 'Loading…',
  networkErrorMessage: 'Couldn’t load the emojis. Try again in a moment.',
  regionLabel: 'Emojis',
  searchDescription: 'When there are results, press up or down to pick one and Enter to choose it.',
  searchLabel: 'Search',
  searchResultsLabel: 'Search results',
  skinToneDescription: 'When open, press up or down to pick one and Enter to choose it.',
  skinToneLabel: 'Choose a skin tone (now {skinTone})',
  skinTonesLabel: 'Skin tones',
  skinTones: ['Default', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'],
  categories: {
    custom: 'Custom',
    'smileys-emotion': 'Smileys and emotion',
    'people-body': 'People and body',
    'animals-nature': 'Animals and nature',
    'food-drink': 'Food and drink',
    'travel-places': 'Travel and places',
    activities: 'Activities',
    objects: 'Objects',
    symbols: 'Symbols',
    flags: 'Flags'
  }
};

// Inside the picker's shadow root: no favourites row (ours is above it).
const SHADOW_STYLES = '.favorites{display:none!important}';

function readRecent() {
  try {
    return parseRecent(window.localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
}

function saveRecent(list) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Private browsing or storage full: recently used just isn't kept.
  }
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

// open: show it. mine: your current reaction (ringed in recently used).
// onPick(emoji) once per choice; onClose when it's dismissed.
export default function EmojiPicker({ open, mine, onPick, onClose }) {
  const dialogRef = useRef(null);
  const hostRef = useRef(null);
  const pickerRef = useRef(null);
  const returnFocus = useRef(null);
  const [recent, setRecent] = useState([]);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  const choose = (emoji) => {
    if (!emoji) return;
    const next = pushRecent(readRecent(), emoji);
    saveRecent(next);
    setRecent(next);
    pickRef.current(emoji);
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  // Open and close the dialog; focus goes back where it was.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement;
      setRecent(readRecent());
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      const back = returnFocus.current;
      returnFocus.current = null;
      if (back?.isConnected) back.focus?.();
    }
  }, [open]);

  // The picker itself, once, the first time it's opened.
  useEffect(() => {
    if (!open || pickerRef.current) return undefined;
    let cancelled = false;
    import('emoji-picker-element/picker')
      .then(({ default: Picker }) => {
        if (cancelled || pickerRef.current || !hostRef.current) return;
        // dataSource is given here, before the picker's first data load, so
        // the default (a CDN) is never fetched.
        const picker = new Picker({ dataSource: DATA_SOURCE, locale: 'en', i18n: I18N });
        picker.classList.add('dark');
        const style = document.createElement('style');
        style.textContent = SHADOW_STYLES;
        picker.shadowRoot?.appendChild(style);
        picker.addEventListener('emoji-click', (event) => chooseRef.current(event.detail?.unicode));
        hostRef.current.appendChild(picker);
        pickerRef.current = picker;
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(
    () => () => {
      pickerRef.current?.remove();
      pickerRef.current = null;
    },
    []
  );

  return (
    <dialog
      ref={dialogRef}
      className={styles.emojiSheet}
      aria-labelledby="emoji-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click on the backdrop (the dialog itself, outside its panel) closes it.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.emojiPanel}>
        <div className={styles.emojiHead}>
          <h2 id="emoji-sheet-title">Add a reaction</h2>
          <button type="button" className={styles.stripCancel} onClick={onClose} aria-label="Close" title="Close">
            <CloseIcon />
          </button>
        </div>
        {recent.length ? (
          <div className={styles.emojiRecent}>
            <h3>Recently used</h3>
            <div className={styles.emojiRecentRow} role="group" aria-label="Recently used">
              {recent.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={`${styles.quickEmoji} ${mine === emoji ? styles.quickMine : ''}`}
                  aria-label={reactLabel(emoji)}
                  aria-pressed={mine === emoji}
                  onClick={() => choose(emoji)}
                >
                  <span aria-hidden="true">{emoji}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {failed ? <p className={styles.whoNote}>Couldn’t load the emojis. Try again in a moment.</p> : null}
        {/* The picker element is put in here by hand (it isn't React's). */}
        <div ref={hostRef} className={styles.emojiHost} />
      </div>
    </dialog>
  );
}
