'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Choices from './Choices';
import Field from './Field';
import FormMessage from './FormMessage';
import TextLink from './TextLink';
import { ButtonRow, buttonClass } from './Button';
import styles from './ReportButton.module.css';

export const REPORT_REASONS = [
  'Harassment or bullying',
  'Sexual or explicit content',
  'Hate or abuse',
  'Spam or scam',
  'Someone’s privacy',
  'Something else'
];

// "Report" on a member's profile or a gallery photo: a small dialog with the
// reason and an optional note, sent to POST /api/v1/reports.
//   kind      'member' | 'photo'
//   targetId  the member's or photo's id; eventId for a photo
//   what      the thing in words, for the dialog title ("Bertie", "this photo")
//   className for the trigger (the photo viewer passes its own button style);
//             without one it's a quiet text link
export default function ReportButton({ kind, targetId, eventId = null, what, className, label = 'Report' }) {
  const ref = useRef(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (open && ref.current && !ref.current.open) ref.current.showModal();
  }, [open]);

  const close = () => {
    ref.current?.close();
    setOpen(false);
    setError(null);
  };

  const start = () => {
    setReason(null);
    setNote('');
    setDone(null);
    setError(null);
    setOpen(true);
  };

  const send = async () => {
    if (!reason) return setError('Choose what’s wrong.');
    setSending(true);
    setError(null);
    try {
      const text = note.trim() ? `${reason}: ${note.trim()}` : reason;
      const res = await fetch('/api/v1/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, targetId, eventId: eventId || undefined, reason: text })
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409) setDone(data?.error || 'You’ve already reported this. The team will look at it.');
      else if (!res.ok) throw new Error(data?.error || 'We couldn’t send your report. Please try again.');
      else setDone('Thanks. The team will look at it.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const trigger = className ? (
    <button type="button" className={className} onClick={start} aria-haspopup="dialog">
      {label}
    </button>
  ) : (
    <TextLink tone="mute" onClick={start} aria-haspopup="dialog">
      {label}
    </TextLink>
  );

  return (
    <>
      {trigger}
      {open ? (
        <dialog
          ref={ref}
          className={styles.dialog}
          aria-labelledby={titleId}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          // Clicks inside the photo viewer shouldn't reach it.
          onClick={(e) => e.stopPropagation()}
        >
          <h2 id={titleId} className={styles.title}>
            Report {what}
          </h2>
          {done ? (
            <>
              <p className={styles.done} role="status">
                {done}
              </p>
              <ButtonRow align="end">
                <button type="button" className={buttonClass({ size: 'sm' })} onClick={close} autoFocus>
                  Done
                </button>
              </ButtonRow>
            </>
          ) : (
            <>
              <p className={styles.intro}>Only the team sees reports. They look at every one within 24 hours.</p>
              <Choices
                legend="What’s wrong?"
                column
                value={reason}
                onChange={(value) => {
                  setReason(value);
                  setError(null);
                }}
                options={REPORT_REASONS.map((r) => ({ value: r, label: r }))}
              />
              <Field
                as="textarea"
                rows={3}
                maxLength={400}
                label="Anything else the team should know? (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <FormMessage tone="error">{error}</FormMessage>
              <ButtonRow align="end">
                <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={close} disabled={sending}>
                  Cancel
                </button>
                <button type="button" className={buttonClass({ size: 'sm' })} onClick={send} disabled={sending}>
                  {sending ? 'Sending…' : 'Send report'}
                </button>
              </ButtonRow>
            </>
          )}
        </dialog>
      ) : null}
    </>
  );
}
