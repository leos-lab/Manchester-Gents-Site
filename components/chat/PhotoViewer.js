'use client';

import { useEffect, useRef } from 'react';
import styles from './ChatApp.module.css';

// A chat photo, full screen, with Save. A modal dialog: Escape, the backdrop
// or Close shut it, and focus goes back to the photo in the chat.
//   photo  { src, from, name }  (name: what it's saved as), or null
export default function PhotoViewer({ photo, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (photo && dialog && !dialog.open) dialog.showModal();
  }, [photo]);
  if (!photo) return null;
  return (
    // A click on the backdrop closes it; the keyboard has Escape and Close.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className={styles.viewer}
      data-covers
      aria-label={photo.from}
      onClose={onClose}
      onClick={(e) => e.target.tagName !== 'IMG' && !e.target.closest('a, button') && ref.current?.close()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt={photo.from} />
      <div className={styles.viewerBar}>
        <span>{photo.from}</span>
        <a href={photo.src} download={photo.name}>
          Save photo
        </a>
        <button type="button" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
