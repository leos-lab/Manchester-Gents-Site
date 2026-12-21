'use client';

import styles from './ChatApp.module.css';

// Under your latest message: "Read 9.41pm", "Read by 3", "Seen by 42" or
// "Sent" (lib/chatReceipts.js, as the app's src/components/chat/
// ReceiptLine.js). Clicking it opens Message info: who has read it and when,
// and who hasn't yet.
//   text          the line
//   announcement  under an announcement card (which has its own margins)
export default function ReceiptLine({ text, onOpen, announcement = false }) {
  return (
    <p className={`${styles.receipt} ${announcement ? styles.receiptAnnouncement : ''}`}>
      {/* The title is its description for screen readers too (the app's hint). */}
      <button type="button" className={styles.receiptButton} onClick={onOpen} title="Shows who has read your message">
        {text}
      </button>
    </p>
  );
}
