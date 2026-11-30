'use client';

import { nightButtonClass } from '@/components/night';
import styles from './ConfirmButtons.module.css';

// "Are you sure?" in place: the question, the safe choice first (gold), then
// the one that does it (a red-edged line button).
// question, keepLabel, confirmLabel, busyLabel (while busy), onKeep, onConfirm, busy
export default function ConfirmButtons({
  question,
  keepLabel = 'Cancel',
  confirmLabel,
  busyLabel,
  onKeep,
  onConfirm,
  busy = false,
  size = 'sm',
  className
}) {
  return (
    <div className={[styles.confirm, className].filter(Boolean).join(' ')} role="group" aria-label={question}>
      {question ? <p className={styles.question}>{question}</p> : null}
      <div className={styles.buttons}>
        <button type="button" className={nightButtonClass({ variant: 'gold', size })} disabled={busy} onClick={onKeep}>
          {keepLabel}
        </button>
        <button
          type="button"
          className={nightButtonClass({ variant: 'line', size, className: styles.danger })}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy && busyLabel ? busyLabel : confirmLabel}
        </button>
      </div>
    </div>
  );
}
